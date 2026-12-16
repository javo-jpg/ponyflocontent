/* Ponyflo: conecta la experiencia inmersiva con el carrito, stock y checkout reales de Shopify. */
'use strict';
(function(){
  var DATA = window.PF_SHOP || {};
  var CONTACT_EMAIL = window.PF_CONTACT_EMAIL || '';
  var norm = function(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/\s+/g,' ').trim();};
  var same = function(a,b){a=norm(a);b=norm(b);return a===b||(a.length>5&&b.length>5&&a.slice(0,8)===b.slice(0,8));};

  // Precios, URLs y variantes reales por color
  PRODUCTS.forEach(function(p){
    var d = DATA[p.id]; if(!d) return;
    if (typeof d.price === 'number') p.price = Math.round(d.price);
    p.url = d.url;
    p.vids = p.colors.map(function(c){ return d.variants.find(function(v){return same(v.color,c[0]);}) || null; });
  });
  var vOf = function(id,color){var p=getProduct(id);return p&&p.vids?p.vids[color]:null;};
  var variantIndex = {};
  PRODUCTS.forEach(function(p){(p.vids||[]).forEach(function(v,i){if(v)variantIndex[v.id]={id:p.id,color:i};});});

  // Sincroniza la bolsa local con el carrito de Shopify
  var queue = Promise.resolve();
  function syncCart(){
    var updates = {};
    Object.keys(variantIndex).forEach(function(vid){updates[vid]=0;});
    cart.forEach(function(x){var v=vOf(x.id,x.color);if(v)updates[v.id]=(updates[v.id]||0)+x.qty;});
    queue = queue.then(function(){
      return fetch('/cart/update.js',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({updates:updates})});
    }).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;});
    return queue;
  }

  var baseSave = saveCart;
  saveCart = function(){ baseSave(); syncCart(); };

  var baseAdd = addItem;
  addItem = function(id,color,qty,open){
    var v = vOf(id,color);
    if (v && !v.available){ toast('Este color está agotado por ahora. Prueba otro.'); return; }
    baseAdd(id,color,qty===undefined?1:qty,open===undefined?true:open);
  };

  // "Revisar pedido" lleva al checkout real
  renderCheckout = function(){
    if(!cart.length) return;
    toast('Te llevamos a pagar…');
    syncCart().then(function(){ window.location.href='/checkout'; });
  };

  // Ya no hay feed de Instagram por API en esta versión: se muestra la galería de campaña
  loadInstagramFeed = function(){};

  // Mayoreo, despedidas y equipos: se envía a Ponyflo por el formulario de contacto de Shopify
  var baseRenderBusiness = renderBusiness;
  renderBusiness = function(){
    baseRenderBusiness();
    var grid = document.querySelector('#business-form .form-grid');
    if (grid && !document.getElementById('business-email')){
      var wrap = document.createElement('div');
      wrap.className = 'full-span';
      wrap.innerHTML = '<label for="business-email">Tu correo</label><input id="business-email" name="email" type="email" maxlength="180" required autocomplete="email" placeholder="tucorreo@ejemplo.com">'+
        '<label for="business-phone" style="margin-top:14px">WhatsApp (opcional)</label><input id="business-phone" name="phone" type="tel" maxlength="30" autocomplete="tel" placeholder="10 dígitos">';
      grid.insertBefore(wrap, grid.firstChild);
    }
  };
  var basePrepare = prepareRequest;
  prepareRequest = function(form){
    var fd = new FormData(form);
    var email = String(fd.get('email')||''), phone = String(fd.get('phone')||''), org = String(fd.get('organization')||'');
    basePrepare(form);
    var note = document.querySelector('#business-content .draft-note');
    if (note) note.textContent = 'Enviando tu solicitud…';
    var body = new FormData();
    body.append('form_type','contact'); body.append('utf8','✓');
    body.append('contact[email]', email);
    body.append('contact[name]', org);
    body.append('contact[phone]', phone);
    body.append('contact[body]', requestText.replace('BORRADOR SIN ENVIAR','SOLICITUD DESDE LA WEB')+(phone?'\nWhatsApp: '+phone:''));
    fetch('/contact',{method:'POST',body:body,credentials:'same-origin'}).then(function(r){
      var ok = r.ok && !/challenge/.test(r.url||'');
      if (note) note.textContent = ok ? 'Listo: tu solicitud llegó a Ponyflo. Te escribimos pronto a '+email+'.' : 'No pudimos enviarla desde aquí. Descárgala y mándala a '+(CONTACT_EMAIL||'nuestro correo')+'.';
    }).catch(function(){ if (note) note.textContent = 'No pudimos enviarla desde aquí. Descárgala y mándala a '+(CONTACT_EMAIL||'nuestro correo')+'.'; });
  };

  // Textos de la tienda real y colores agotados
  var NOTES = [
    [/^Draft interactivo/, 'Envío gratis, siempre. Pagas seguro en el checkout de Shopify.'],
    [/^Simulación sin cobros/, 'Envío gratis, siempre. Impuestos incluidos. Pagas seguro en el checkout.'],
    [/^Recorrido de demostración/, '']
  ];
  function polish(root){
    (root.querySelectorAll ? root : document).querySelectorAll('.draft-note').forEach(function(n){
      NOTES.forEach(function(r){ if (r[0].test(n.textContent)) n.textContent = r[1]; });
    });
    document.querySelectorAll('.swatch[data-swatch]:not([data-pf])').forEach(function(b){
      b.setAttribute('data-pf','1');
      var v = vOf(b.dataset.swatch, Number(b.dataset.color));
      if (v && !v.available){ b.classList.add('pf-sold'); b.title = (b.getAttribute('aria-label')||'') + ' · agotado'; b.setAttribute('aria-label',(b.getAttribute('aria-label')||'')+', agotado'); }
    });
    var detail = document.getElementById('product-detail');
    if (detail && detail.childElementCount && !detail.querySelector('.pf-full-link')){
      var p = getProduct(activeProduct);
      var actions = detail.querySelector('[data-add-modal]');
      if (p && p.url && actions){
        var a = document.createElement('a'); a.className='text-link pf-full-link'; a.href=p.url; a.textContent='Ver ficha completa';
        actions.parentNode.insertAdjacentElement('afterend', a);
      }
      var v = vOf(activeProduct, modalColor);
      var btn = detail.querySelector('[data-add-modal]');
      if (btn && v){ btn.disabled = !v.available; btn.textContent = v.available ? 'Agregar a la bolsa' : 'Agotada en este color'; }
    }
  }
  new MutationObserver(function(){ polish(document); }).observe(document.body,{childList:true,subtree:true});

  // Al cargar: la bolsa refleja el carrito real de Shopify
  fetch('/cart.js',{headers:{Accept:'application/json'}}).then(function(r){return r.json();}).then(function(c){
    var next = [];
    (c.items||[]).forEach(function(it){
      var m = variantIndex[it.variant_id]; if(!m) return;
      var line = next.find(function(x){return x.id===m.id&&x.color===m.color;});
      if (line) line.qty += it.quantity; else next.push({id:m.id,color:m.color,qty:Math.min(99,it.quantity)});
    });
    cart = next; baseSave(); renderCart(); polish(document);
  }).catch(function(){ polish(document); });

  renderProducts(); renderHomeProducts(); polish(document);
})();
