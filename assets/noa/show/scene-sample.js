// What a customer sees on the order page, with invented details. Loaded only in the test view, where payment is blocked:
// /noa-order?test=1#offer=scene, with &view=paid and &view=sent the same order after payment, and with &view=done after delivery.
const brief = {business_name:'מזרני שנ״צ', approved_script:'מזרני שנ״צ\n״הוא עוד מתלבט״\n\nשנייה 0\nרואים: שליח גמור מעייפות נשכב ״רק לשנייה״ על מזרן התצוגה. נעל אחת נופלת לו מהרגל, והוא כבר ישן.\nשומעים: הנעל פוגעת ברצפה. נחירה.\n\nסוף: מזרני שנ״צ. באים לנסות. נשארים לישון.'};
export const sceneSample = view => {
  const order = {order_id:'FN-00000000', product:'noa_590', offer:'scene', currency:'ILS', amount:'390.00', status:'created', noa_draft_approved:true, brief, contact:{},
    extra:{name:'סיום נוסף וגרסה קצרה לסטורי', amount:'90.00', base:'390.00', chosen:false}};
  // Right after the payment, with the closing slide waiting for the customer; and once it was sent.
  const slide = {name:'מזרני שנ״צ', line:'באים לנסות. נשארים לישון.', details:''};
  const paid = {...order, status:'paid', paid:true};
  if (view === 'paid') return {...paid, portal:{stage:'ready_for_production', files:[], canUpload:true, slide:{...slide, phone:'050-0000000'}}};
  if (view === 'sent') return {...paid, portal:{stage:'ready_for_production', files:[{id:'1', name:'לוגו.png'}], canUpload:false, materialsDone:true, note:'', slide:{...slide, details:'הרצל 12, חיפה · 050-0000000', saved:true}}};
  if (view !== 'done') return order;
  const until = new Date(Date.now() + 14 * 86400000).toISOString();
  return {...order, status:'paid', paid:true, delivery_url:'/assets/noa/scene/card.jpg', portal:{stage:'delivered', version:1, files:[], materialsDone:true,
    again:{amount:'290.00', until, link:'https://wa.me/972559501280'}, friend:{amount:'100.00', link:'https://wa.me/972559501280'}}};
};
