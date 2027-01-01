// How a customer pays, in words. The texts name PayPal as they were approved; once SUMIT clears the payments the same
// texts say "credit card" and name nobody. One place, so no message goes on promising a way to pay that is gone.
import { cfg } from './config.js';

const swaps = [
  ['בכרטיס אשראי או בחשבון פייפאל, בעמוד המאובטח של פייפאל', 'בכרטיס אשראי, בתוך עמוד ההזמנה'],
  ['בקישור האישי שהמערכת שולחת, דרך פייפאל', 'בקישור האישי שהמערכת שולחת, בכרטיס אשראי'],
  ['בכרטיס אשראי או בפייפאל', 'בכרטיס אשראי'],
  ['משלמים 590 ₪ דרך PayPal', 'משלמים 590 ₪ בכרטיס אשראי'],
  ['בחלון של PayPal עד הסוף', 'בעמוד ההזמנה עד הסוף'],
  ['פייפאל עדיין בודקים את התשלום.', 'התשלום עדיין בבדיקה.'],
  ['שהתשלום בבדיקה אצל פייפאל', 'שהתשלום בבדיקה'],
  ['590 ₪ · PayPal', '590 ₪ · כרטיס אשראי'],
];
export const payWords = text => cfg.sumit.chosen ? swaps.reduce((t, [from, to]) => t.replaceAll(from, to), text) : text;
