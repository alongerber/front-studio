// The order page speaks to someone who orders a roast of a groom, on the same order and the same payment.
// No delivery time and no number of corrections is written here.
const el = id => document.getElementById(id);
const line = (text, big) => Object.assign(document.createElement('span'), {className:big ? 'pay-line pay-big' : 'pay-line', textContent:text});

export function roastWords() {
  document.title = 'הרוסט לחתן · 590 ₪';
  document.querySelector('.order-product').textContent = 'רוסט לחתן עם נועה';
  document.querySelector('.order-terms span').textContent = 'סרטון של כדקה, לכל החבורה';
  document.querySelector('.order-includes').textContent = 'אני כותבת ויורדת עליו. הטעימה בחינם. הרוסט המלא בתשלום, אחרי שאישרת אותה.';
  document.querySelector('.order-extras').remove();
  const plain = document.querySelector('.pay-plain');
  plain.textContent = 'הזמנת הרוסט לחתן';
  el('heading').replaceChildren(plain, line('אתם כבר צחקתם.'), ' ', line('עכשיו'), ' ', line('תורו.', true));
  const [approved, next] = document.querySelectorAll('.pay-sub span');
  approved.textContent = 'אישרת את הטעימה.';
  next.textContent = '590\u00a0₪, ואני מתחילה לכתוב את הרוסט המלא.';
  document.querySelector('#approved-script summary').textContent = 'הטעימה שאישרת';
  el('order-name').querySelector('span').textContent = 'שם החתן';
  el('order-name').querySelector('input').autocomplete = 'off';
  el('agree-what').textContent = 'אישרתי את הטעימה והתשלום הוא עבור הרוסט המלא שנבנה עליה.';
  document.querySelector('#materials h2').textContent = 'עוד סיפורים על החתן';
  document.querySelector('#materials > p').textContent = 'כאן כותבים את כל מה שהחבורה זוכרת. אפשר לצרף גם תמונות שיש לכם רשות להשתמש בהן.';
  document.querySelector('label[for=material-note]').textContent = 'הסיפורים, ההרגלים והמשפטים הקבועים שלו';
  el('material-note').placeholder = 'למשל, מה הוא אומר בכל פעם שהוא מאחר';
  el('materials-done').textContent = 'שלחנו הכול, אפשר להתקדם';
}
