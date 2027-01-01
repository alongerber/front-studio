(function(){'use strict';
  var F=window.FRONT, state=document.getElementById('state'), token=new URLSearchParams(location.hash.slice(1)).get('w');
  if(token){try{sessionStorage.setItem('front_wa_checkout',token);}catch(e){}history.replaceState(null,'',location.pathname);}
  else{try{token=sessionStorage.getItem('front_wa_checkout');}catch(e){}}
  if(!token){state.textContent='חסר קישור אישי. חזרו להודעה בוואטסאפ ופתחו משם את הקישור.';return;}
  F.api('/api/whatsapp/checkout',{token:token}).then(function(r){
    if(r.test_mode&&!r.order){state.textContent='קישור בדיקת מערכת — התשלום חסום ולא ייגבה כסף.';return;}
    var order=r.order, own={order_id:r.order_id,token:r.token};
    // Keep this checkout bound to its WhatsApp order; never reuse another browser order or auto-create a second order.
    F.order=own; F.ensureOrder=function(){return Promise.resolve(own);};
    state.textContent='הזמנה '+order.order_id;
    if(order.paid){state.textContent='התשלום התקבל ואומת.';document.getElementById('paid').hidden=false;document.getElementById('resume').href=r.resume_url;return;}
    if(order.refunded){state.textContent='הזמנה זו הוחזרה. פנו לעזרה לפני ביצוע הזמנה נוספת.';return;}
    if(order.status==='pending'){state.textContent='התשלום ממתין לאישור. אין לשלם שוב. אפשר לבדוק את ההזמנה בקישור למטה.';document.getElementById('paid').hidden=false;document.getElementById('resume').href=r.resume_url;return;}
    document.getElementById('checkout').hidden=false;
    F.renderCheckout({buttons:document.getElementById('ppButtons'),msg:document.getElementById('payMsg'),look:'paper',buyer:!(order.contact&&order.contact.name&&order.contact.email),where:function(){return 'whatsapp_checkout';}});
  }).catch(function(e){state.className='err';state.textContent=e.status===404?'הקישור פג או אינו תקין. אפשר לבקש קישור חדש בוואטסאפ.':'לא הצלחנו לטעון את ההזמנה. רעננו את הדף; אין צורך לשלם שוב אם כבר אישרתם תשלום.';});
})();
