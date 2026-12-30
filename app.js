(() => {
  const cfg=window.ROOPAM_CONFIG||{};
  const configured=cfg.supabaseUrl&&!cfg.supabaseUrl.includes("YOUR_")&&cfg.supabaseAnonKey&&!cfg.supabaseAnonKey.includes("YOUR_");
  const db=configured&&window.supabase?window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey):null;
  const $=id=>document.getElementById(id);
  const money=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(n||0));
  const message=(id,value)=>{if($(id))$(id).textContent=value||"";};
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  $("year").textContent=new Date().getFullYear();
  let activeRole="guest";

  function showRole(role){
    activeRole=role;
    $("login-screen").hidden=role!=="guest";
    $("customer-app").hidden=role!=="customer";
    $("store-header").hidden=role!=="customer";
    $("store-footer").hidden=role!=="customer";
    $("admin").hidden=role!=="admin";
    $("admin-workspace").hidden=role!=="admin";
    if(role==="customer")window.history.replaceState(null,"",location.pathname+location.search+"#collection");
    else if(role==="admin")window.history.replaceState(null,"",location.pathname+location.search+"#admin");
    else window.history.replaceState(null,"",location.pathname+location.search);
  }

  async function isAdmin(){
    if(!db)return false;
    const {data:{user}}=await db.auth.getUser();
    if(!user)return false;
    const {data,error}=await db.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle();
    return !error&&!!data;
  }

  async function refreshCustomer(){
    const {data:{session},error}=await db.auth.getSession();
    if(error){message("customer-message",error.message);return;}
    if(!session)return;
    const user=session.user;
    $("google-signin-button").hidden=true;
    $("customer-signout-button").hidden=false;
    const {data:profile,error:profileError}=await db.from("customer_profiles").select("full_name,mobile_number").eq("user_id",user.id).maybeSingle();
    if(profileError){
      $("customer-status").textContent="Your account is signed in, but customer details could not be loaded. Please contact the store administrator.";
      message("customer-message",profileError.message);
      $("customer-profile-form").hidden=true;
      return;
    }
    if(profile){
      $("customer-status").textContent="Welcome, "+(profile.full_name||user.email)+". Your customer profile is complete.";
      $("customer-profile-form").hidden=true;
      $("delivery-name").value=profile.full_name||"";
      $("delivery-mobile").value=profile.mobile_number||"";
      message("customer-message","");
    }else{
      $("customer-status").textContent="Complete your customer details to start shopping.";
      $("customer-full-name").value=user.user_metadata?.full_name||user.user_metadata?.name||"";
      $("customer-profile-form").hidden=false;
    }
  }

  async function loadPublicProducts(){
    if(activeRole!=="customer")return;
    const {data,error}=await db.from("products").select("id,product_code,name,category,price,weight_g,description,image_urls,stock_qty").eq("is_published",true).order("created_at",{ascending:false});
    if(error){$("product-grid").innerHTML='<div class="empty-state">The collection is temporarily unavailable.</div>';return;}
    $("product-grid").innerHTML=data.length?data.map(p=>'<article class="product-card"><img loading="lazy" src="'+esc((p.image_urls||[])[0]||"")+'" alt="'+esc(p.name)+'"><div class="product-info"><h3>'+esc(p.name)+'</h3><p>'+esc(p.category||"ROOPAM Collection")+'</p><div class="price">'+money(p.price)+'</div><small class="product-stock">'+(p.stock_qty>0?"Available":"Currently out of stock")+'</small><button class="button button-maroon add-cart" data-id="'+p.id+'" '+(p.stock_qty<1?"disabled":"")+'>'+"Add to cart"+'</button></div></article>').join(""):'<div class="empty-state">Our collection is being prepared. Please visit again soon.</div>';
  }

  async function loadAdminProducts(){
    const {data,error}=await db.from("products").select("*").order("created_at",{ascending:false});
    if(error){$("admin-product-list").textContent="Unable to load products: "+error.message;return;}
    $("admin-product-list").innerHTML=data.length?data.map(p=>'<div class="admin-product-row"><img src="'+esc((p.image_urls||[])[0]||"")+'" alt=""><div class="grow"><strong>'+esc(p.product_code)+' · '+esc(p.name)+'</strong><small>'+money(p.price)+' · '+(p.is_published?"Published":"Draft")+' · Stock '+p.stock_qty+'</small></div><button class="button button-outline" data-edit="'+p.id+'">Edit</button><button class="button button-outline" data-delete="'+p.id+'">Delete</button></div>').join(""):"<p class='muted'>No products added yet.</p>";
  }

  async function resolveRole(){
    if(!db){showRole("guest");message("login-message","Setup required: Supabase configuration is missing.");return;}
    const {data:{session},error}=await db.auth.getSession();
    if(error){showRole("guest");message("login-message",error.message);return;}
    if(!session){showRole("guest");return;}
    if(await isAdmin()){
      showRole("admin");
      await loadAdminProducts();
    }else{
      showRole("customer");
      await refreshCustomer();
      await loadPublicProducts();
    }
  }

  async function signInGoogle(){
    if(!db){message("entry-customer-message","Please configure Supabase first.");return;}
    message("entry-customer-message","Redirecting to Google…");
    const {error}=await db.auth.signInWithOAuth({provider:"google",options:{redirectTo:window.location.origin}});
    if(error)message("entry-customer-message",error.message);
  }
  $("entry-google-signin-button").addEventListener("click",signInGoogle);
  $("google-signin-button").addEventListener("click",signInGoogle);

  $("customer-profile-form").addEventListener("submit",async e=>{
    e.preventDefault();
    const {data:{user},error:userError}=await db.auth.getUser();
    if(userError||!user){message("customer-message","Please sign in with Google again.");return;}
    const fullName=$("customer-full-name").value.trim(),mobile=$("customer-mobile").value.trim();
    if(!fullName||!mobile){message("customer-message","Please enter your name and mobile number.");return;}
    message("customer-message","Saving your details…");
    const {error}=await db.from("customer_profiles").upsert({user_id:user.id,full_name:fullName,mobile_number:mobile},{onConflict:"user_id"});
    if(error){message("customer-message","Could not save your details: "+error.message);return;}
    message("customer-message","Registration completed successfully.");
    await refreshCustomer();await loadPublicProducts();
  });
  $("customer-signout-button").addEventListener("click",async()=>{await db.auth.signOut();await resolveRole();});
  $("login-form").addEventListener("submit",async e=>{
    e.preventDefault();
    if(!db){message("login-message","Please configure Supabase first.");return;}
    message("login-message","Signing in…");
    const {error}=await db.auth.signInWithPassword({email:$("admin-email").value,password:$("admin-password").value});
    if(error){message("login-message",error.message);return;}
    if(!(await isAdmin())){await db.auth.signOut();message("login-message","This account is not authorised as a store administrator.");return;}
    await resolveRole();
  });
  $("signout-button").addEventListener("click",async()=>{await db.auth.signOut();await resolveRole();});
  $("reset-product").addEventListener("click",()=>{$("product-form").reset();$("product-id").value="";});
  $("product-form").addEventListener("submit",async e=>{
    e.preventDefault();
    if(activeRole!=="admin"||!(await isAdmin())){message("product-message","Administrator access required.");return;}
    const id=$("product-id").value;let imageUrls=[];
    if(id){const {data}=await db.from("products").select("image_urls").eq("id",id).single();imageUrls=data?.image_urls||[];}
    const files=Array.from($("product-images").files);
    for(const file of files){
      if(file.size>5*1024*1024){message("product-message","Each image must be 5 MB or smaller.");return;}
      if(!["image/jpeg","image/png","image/webp"].includes(file.type)){message("product-message","Only JPG, PNG and WebP images are allowed.");return;}
      const path=Date.now()+"-"+Math.random().toString(36).slice(2)+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
      const {error}=await db.storage.from(cfg.storageBucket||"product-images").upload(path,file,{upsert:false,contentType:file.type});
      if(error){message("product-message","Image upload failed: "+error.message);return;}
      const {data}=db.storage.from(cfg.storageBucket||"product-images").getPublicUrl(path);imageUrls.push(data.publicUrl);
    }
    const product={product_code:$("product-code").value.trim(),name:$("product-name").value.trim(),category:$("product-category").value,price:Number($("product-price").value),weight_g:Number($("product-weight").value||0),stock_qty:Number($("product-stock").value||0),description:$("product-description").value.trim(),is_published:$("product-published").checked,image_urls:imageUrls};
    const result=id?await db.from("products").update(product).eq("id",id):await db.from("products").insert(product);
    if(result.error){message("product-message","Save failed: "+result.error.message);return;}
    message("product-message","Product saved.");$("product-form").reset();$("product-id").value="";await loadAdminProducts();
  });
  $("admin-product-list").addEventListener("click",async e=>{
    const edit=e.target.dataset.edit,del=e.target.dataset.delete;
    if(edit){
      const {data,error}=await db.from("products").select("*").eq("id",edit).single();if(error)return;
      $("product-id").value=data.id;$("product-code").value=data.product_code;$("product-name").value=data.name;$("product-category").value=data.category;$("product-price").value=data.price;$("product-weight").value=data.weight_g||"";$("product-stock").value=data.stock_qty;$("product-description").value=data.description||"";$("product-published").checked=data.is_published;$("product-images").value="";
      window.scrollTo({top:$("product-form").getBoundingClientRect().top+scrollY-30,behavior:"smooth"});
    }
    if(del&&confirm("Delete this product?")){const {error}=await db.from("products").delete().eq("id",del);if(error)alert(error.message);else await loadAdminProducts();}
  });
  if(db)db.auth.onAuthStateChange(()=>{setTimeout(resolveRole,0);});
  resolveRole();
})();
