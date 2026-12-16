import { getVercelOidcToken } from '@vercel/oidc';
import { MODEL, modelMessages, responseSchema } from './noa-revenue-core.js';
import {DIRECT_MODEL,DIRECT_PROFILE} from './noa-prompts/direct.js';
export const QA_MODEL = 'openai/gpt-4.1';
export async function infer(state,input,correction='', fetcher=fetch, credential=null,options={}) {
  const model=state.model;
  if(![MODEL,QA_MODEL].includes(model)&&!(model===DIRECT_MODEL&&state.researchProfile===DIRECT_PROFILE&&options.blindMessages))throw Object.assign(new Error('invalid_model'),{status:400});
  const key=credential||process.env.AI_GATEWAY_API_KEY||await getVercelOidcToken().catch(()=>null);
  if(!key)throw Object.assign(new Error('model_identity_unavailable'),{status:503});
  const messages=options.blindMessages?options.blindMessages.map(m=>({...m})):modelMessages(state,input,correction);
  if(options.candidate)messages.push({role:'user',content:JSON.stringify({draft_to_review:options.candidate})});
  if(options.creativeData)messages.push({role:'user',content:JSON.stringify(options.creativeData)});
  const body={model,messages,max_tokens:options.maxTokens||(model===MODEL?2400:1600),response_format:{type:'json_schema',json_schema:{name:options.schemaName||'noa_revenue_reply',strict:true,schema:options.schema||responseSchema}}};
  if(model===MODEL||model===DIRECT_MODEL)body.reasoning_effort=options.reasoning||'low';
  const r=await fetcher('https://ai-gateway.vercel.sh/v1/chat/completions',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(options.timeoutMs||23000),
    headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok){
    // Never expose gateway errors, keys, or customer content. No silent fallback.
    if(r.status===402)throw Object.assign(new Error('gateway_credits_required'),{status:402});
    throw Object.assign(new Error(r.status===403&&model===MODEL?'sol_requires_credits':'model_unavailable'),{status:r.status===403?403:503});
  }
  const d=await r.json();
  if(d.choices?.[0]?.finish_reason==='length') throw Object.assign(new Error('model_output_incomplete'),{status:503});
  let response;try{response=JSON.parse(d.choices?.[0]?.message?.content||'');}catch{throw Object.assign(new Error('model_output_invalid'),{status:503});}
  const inputTokens=d.usage?.prompt_tokens,outputTokens=d.usage?.completion_tokens;
  const valid=Number.isFinite(inputTokens)&&Number.isFinite(outputTokens)&&inputTokens>=0&&outputTokens>=0;
  return {response,usage:valid?{input:inputTokens,output:outputTokens,reasoning:d.usage?.completion_tokens_details?.reasoning_tokens??null,estimatedUsd:model===MODEL?(inputTokens*2+outputTokens*10)/1000000:model===DIRECT_MODEL?(inputTokens*8+outputTokens*40)/1000000:null}:null};
}

export const EDITOR_RULE='עורכת קומית קשוחה בתסריט של נועה: אם בטיוטה אין לפחות שתי שורות שמצלצלות תחילה כדו-משמעיות ואז מתגלות כמדויקות לשירות, זו לא נועה. לא להחליף שנינות מרומזת בהומור יומיומי, לא להסתפק בדרמה של לקוח מתוסכל, ולא למחוק את האישיות מהטקסט. שפרי את ההוק ואת ההיפוך; נועה מדברת על העסק בגוף ראשון, לא מציגה הרצאה. עריכה ביקורתית לתסריט המועמד בלבד: שכתבי אם יש משפט שניתן להעתיק לעסק אחר, רמיזה שאינה נכונה מילולית על המוצר, בדיחה מוסברת, פתיחה גנרית או סיום חלש. לא להוסיף עובדות. שמרי את סוג הפעולה, הציטוטים והנתונים מהלקוח; החזירי תסריט מלא 70–100 מילים ו-JSON לפי אותה סכימה.';
