(() => {
  const cfg = window.ROOPAM_CONFIG || {};
  if (!window.supabase || !cfg.supabaseUrl || !cfg.supabaseAnonKey) return;
  const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  const $ = id => document.getElementById(id);
  const money = n => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(n||0));
  const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const CART_KEY = "roopam_cart_v1";
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]"); if(!Array.isArray(cart)) cart=[]; } catch { cart=[]; }
  let activeOrderId = null;
  let currentUser = null;
  const saveCart = () => localStorage.setItem(CART_KEY, JSON.stringify(cart));
  const cartCount = () => cart.reduce((n,x)=>n+x.quantity,0);
  const cartTotal = () => cart.reduce((n,x)=>n+(Number(x.price)*x.quantity),0);

  async function renderProducts(){
    const grid=$("product-grid"); if(!grid) return;
    const {data,error}=await db.from("products").select("id,product_code,name,category,price,weight_g,description,image_urls,stock_qty").eq("is_published",true).order("created_at",{ascending:false});
    if(error) return;
    grid.innerHTML=data.length?data.map(p=>'<article class="product-card"><img loading="lazy" src="'+esc((p.image_urls||[])[0]||"")+'" alt="'+esc(p.name)+'"><div class="product-info"><h3>'+esc(p.name)+'</h3><p>'+esc(p.category||"ROOPAM Collection")+'</p><div class="price">'+money(p.price)+'</div><small class="product-stock">'+(p.stock_qty>0?'Available':'Currently out of stock')+'</small><button class="button button-maroon add-cart" data-id="'+p.id+'" '+(p.stock_qty<1?'disabled':'')+'>Add to cart</button></div></article>').join(""):'<div class="empty-state">Our collection is being prepared. Please visit again soon.</div>';
  }
  function renderCart(){
    $("cart-count").textContent=cartCount();
    const list=$("cart-items");
    if(!cart.length){list.innerHTML='<p class="muted">Your cart is empty. Explore our collection to add jewellery.</p>';}
    else list.innerHTML=cart.map(x=>'<div class="cart-row"><div class="cart-product"><strong>'+esc(x.name)+'</strong><small>'+money(x.price)+' each</small></div><div class="cart-controls"><button type="button" data-dec="'+x.id+'" aria-label="Decrease quantity">−</button><span>'+x.quantity+'</span><button type="button" data-inc="'+x.id+'" aria-label="Increase quantity">+</button><button type="button" class="remove-cart" data-remove="'+x.id+'">Remove</button></div><strong>'+money(x.price*x.quantity)+'</strong></div>').join("");
    $("cart-total").textContent=money(cartTotal());
  }
  function showMessage(id,msg){$(id).textContent=msg||"";}
  async function getUser(){
    const {data:{user}}=await db.auth.getUser(); currentUser=user||null; return currentUser;
  }
  async function loadStoreSettings(){
    const {data}=await db.from("store_settings").select("phonepe_qr_url,upi_id,payment_instructions").eq("id",true).maybeSingle();
    return data;
  }
  async function showPayment(orderId,total){
    activeOrderId=orderId;
    const settings=await loadStoreSettings();
    $("payment-panel").hidden=false;
    $("payment-order-id").textContent=orderId;
    $("payment-amount").textContent=money(total);
    $("payment-qr").src=settings?.phonepe_qr_url||"";
    $("payment-qr").hidden=!settings?.phonepe_qr_url;
    $("payment-no-qr").hidden=!!settings?.phonepe_qr_url;
    $("payment-upi").textContent=settings?.upi_id?("UPI ID: "+settings.upi_id):"";
    $("payment-instructions").textContent=settings?.payment_instructions||"Scan the QR code and pay the exact amount shown.";
    $("payment-panel").scrollIntoView({behavior:"smooth",block:"start"});
  }
  async function refreshOrders(){
    const user=await getUser();
    if(!user){$("my-orders").innerHTML='<p class="muted">Sign in with Google to view your orders.</p>';return;}
    const {data,error}=await db.from("orders").select("id,total_amount,status,created_at,payment_reference").eq("customer_id",user.id).order("created_at",{ascending:false}).limit(20);
    if(error){$("my-orders").textContent=error.message;return;}
    $("my-orders").innerHTML=data.length?data.map(o=>'<div class="order-row"><div><strong>Order '+esc(o.id.slice(0,8).toUpperCase())+'</strong><small>'+new Date(o.created_at).toLocaleString("en-IN")+'</small></div><strong>'+money(o.total_amount)+'</strong><span class="order-status">'+esc(o.status.replaceAll("_"," "))+'</span></div>').join(""):'<p class="muted">No orders yet.</p>';
  }
  $("product-grid").addEventListener("click",e=>{
    const b=e.target.closest(".add-cart"); if(!b)return;
    const card=b.closest(".product-card");
    const name=card.querySelector("h3").textContent;
    const priceText=card.querySelector(".price").textContent;
    const price=Number(priceText.replace(/[^0-9.]/g,""));
    const existing=cart.find(x=>x.id===b.dataset.id);
    if(existing)existing.quantity=Math.min(20,existing.quantity+1);
    else cart.push({id:b.dataset.id,name,price,quantity:1});
    saveCart();renderCart();showMessage("cart-message",name+" added to cart.");
  });
  $("cart-items").addEventListener("click",e=>{
    const id=e.target.dataset.inc||e.target.dataset.dec||e.target.dataset.remove;
    if(!id)return;
    const item=cart.find(x=>x.id===id);if(!item)return;
    if(e.target.dataset.remove){cart=cart.filter(x=>x.id!==id);}
    else if(e.target.dataset.inc){item.quantity=Math.min(20,item.quantity+1);}
    else {item.quantity-=1;if(item.quantity<=0)cart=cart.filter(x=>x.id!==id);}
    saveCart();renderCart();
  });
  $("checkout-form").addEventListener("submit",async e=>{
    e.preventDefault();
    const user=await getUser();
    if(!user){showMessage("checkout-message","Please sign in with Google before checkout.");location.hash="#customer";return;}
    if(!cart.length){showMessage("checkout-message","Your cart is empty.");return;}
    showMessage("checkout-message","Creating your order securely…");
    const address={
      full_name:$("delivery-name").value.trim(),mobile_number:$("delivery-mobile").value.trim(),
      delivery_address:$("delivery-address").value.trim(),city:$("delivery-city").value.trim(),
      state:$("delivery-state").value.trim(),pincode:$("delivery-pincode").value.trim(),
      delivery_note:$("delivery-note").value.trim()
    };
    const {data:orderId,error}=await db.rpc("create_roopam_order",{p_items:cart.map(x=>({product_id:x.id,quantity:x.quantity})),p_address:address});
    if(error){showMessage("checkout-message","Could not create order: "+error.message);return;}
    const total=cartTotal();
    cart=[];saveCart();renderCart();
    $("checkout-form").hidden=true;
    showMessage("checkout-message","Order created. Pay the exact amount and submit your payment proof below.");
    await showPayment(orderId,total);await refreshOrders();
  });
  $("payment-proof-form").addEventListener("submit",async e=>{
    e.preventDefault();
    const user=await getUser();if(!user||!activeOrderId){showMessage("payment-message","Please reopen your pending order.");return;}
    const file=$("payment-proof-file").files[0];if(!file){showMessage("payment-message","Please choose a payment screenshot or PDF.");return;}
    if(file.size>5*1024*1024){showMessage("payment-message","File must be 5 MB or smaller.");return;}
    if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type)){showMessage("payment-message","Upload JPG, PNG, WebP or PDF only.");return;}
    const ext=file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g,"")||"jpg";
    const path=user.id+"/"+activeOrderId+"/"+Date.now()+"."+ext;
    showMessage("payment-message","Uploading payment proof…");
    const {error:uploadError}=await db.storage.from("payment-proofs").upload(path,file,{contentType:file.type,upsert:false});
    if(uploadError){showMessage("payment-message","Upload failed: "+uploadError.message);return;}
    const {error}=await db.rpc("submit_roopam_payment_proof",{p_order_id:activeOrderId,p_proof_path:path,p_reference:$("payment-reference").value.trim()||null});
    if(error){showMessage("payment-message","Proof uploaded but submission failed: "+error.message);return;}
    showMessage("payment-message","Payment proof submitted. Your order is awaiting administrator verification.");
    $("payment-proof-form").reset();await refreshOrders();
  });
  async function adminAllowed(){
    const user=await getUser();if(!user)return false;
    const {data,error}=await db.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle();
    return !error&&!!data;
  }
  async function loadAdminSettings(){
    if(!(await adminAllowed()))return;
    const s=await loadStoreSettings();
    $("admin-upi-id").value=s?.upi_id||"";
    $("admin-payment-instructions").value=s?.payment_instructions||"Scan this QR code and pay the exact order amount.";
    $("admin-qr-preview").src=s?.phonepe_qr_url||"";
    $("admin-qr-preview").hidden=!s?.phonepe_qr_url;
    loadAdminOrders();
  }
  $("admin-payment-settings-form").addEventListener("submit",async e=>{
    e.preventDefault();if(!(await adminAllowed()))return;
    const file=$("admin-qr-file").files[0];let qrUrl=null;
    if(file){
      if(file.size>5*1024*1024||!["image/jpeg","image/png","image/webp"].includes(file.type)){showMessage("admin-settings-message","Choose a JPG, PNG or WebP QR image under 5 MB.");return;}
      const ext=file.name.split(".").pop().toLowerCase();
      const path="phonepe-qr-"+Date.now()+"."+ext;
      const {error}=await db.storage.from("store-assets").upload(path,file,{contentType:file.type,upsert:false});
      if(error){showMessage("admin-settings-message","QR upload failed: "+error.message);return;}
      qrUrl=db.storage.from("store-assets").getPublicUrl(path).data.publicUrl;
    }
    const update={upi_id:$("admin-upi-id").value.trim(),payment_instructions:$("admin-payment-instructions").value.trim(),updated_at:new Date().toISOString()};
    if(qrUrl)update.phonepe_qr_url=qrUrl;
    const {error}=await db.from("store_settings").update(update).eq("id",true);
    showMessage("admin-settings-message",error?"Save failed: "+error.message:"Payment settings saved.");
    if(!error)await loadAdminSettings();
  });
  async function loadAdminOrders(){
    if(!(await adminAllowed()))return;
    const {data,error}=await db.from("orders").select("*").order("created_at",{ascending:false}).limit(50);
    if(error){$("admin-orders").textContent=error.message;return;}
    if(!data.length){$("admin-orders").innerHTML='<p class="muted">No customer orders yet.</p>';return;}
    const chunks=[];
    for(const o of data){
      const {data:items}=await db.from("order_items").select("product_name,product_code,quantity,unit_price,line_total").eq("order_id",o.id);
      let proof="";
      if(o.payment_proof_path){const {data:signed}=await db.storage.from("payment-proofs").createSignedUrl(o.payment_proof_path,300);if(signed?.signedUrl)proof='<a class="text-link" href="'+esc(signed.signedUrl)+'" target="_blank" rel="noopener">View payment proof</a>';}
      const itemText=(items||[]).map(i=>esc(i.product_name)+" × "+i.quantity+" ("+money(i.line_total)+")").join("<br>");
      chunks.push('<article class="admin-order"><div class="admin-order-head"><strong>Order '+esc(o.id.slice(0,8).toUpperCase())+'</strong><span class="order-status">'+esc(o.status.replaceAll("_"," "))+'</span><strong>'+money(o.total_amount)+'</strong></div><p>'+esc(o.customer_name)+' · '+esc(o.customer_mobile)+'</p><p>'+esc(o.delivery_address)+', '+esc(o.delivery_city)+', '+esc(o.delivery_state)+' - '+esc(o.delivery_pincode)+'</p><p>'+itemText+'</p><p>'+proof+(o.payment_reference?' · Ref: '+esc(o.payment_reference):'')+'</p><div class="admin-order-actions">'+(o.status==="payment_submitted"?'<button class="button button-gold" data-paid="'+o.id+'">Approve payment</button><button class="button button-outline" data-reject="'+o.id+'">Reject payment</button>':'')+'</div></article>');
    }
    $("admin-orders").innerHTML=chunks.join("");
  }
  $("admin-orders").addEventListener("click",async e=>{
    const paid=e.target.dataset.paid,reject=e.target.dataset.reject,id=paid||reject;if(!id)return;
    const status=paid?"paid":"rejected";
    if(!confirm(paid?"Confirm that the exact payment is visible in your PhonePe/bank account?":"Reject this payment proof?"))return;
    const {error}=await db.from("orders").update({status,updated_at:new Date().toISOString()}).eq("id",id);
    if(error)alert("Could not update order: "+error.message);else await loadAdminOrders();
  });
  db.auth.onAuthStateChange(()=>setTimeout(()=>{loadAdminSettings();refreshOrders();},0));
  renderCart();renderProducts();refreshOrders();
  setTimeout(()=>{loadAdminSettings();},800);
})();