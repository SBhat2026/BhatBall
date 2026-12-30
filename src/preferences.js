const defaults = {
  quality:'auto', angle:'broadcast', distance:100, marker:'#e4ff59', captionsSize:15,
  tags:true, map:true, hints:true, motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,
  stripes:'classic', pointer:true,
};
const key='studs-up.preferences.v1';
export const prefs={...defaults};
const byId=id=>document.getElementById(id);
const panel=byId('preferences');

export function wirePreferences() {
  let saved;
  try { saved=JSON.parse(localStorage.getItem(key)); } catch {}
  for(const k of Object.keys(defaults)) {
    const el=byId('pref-'+k);
    const val=saved?.[k];
    if(typeof val!==typeof defaults[k]) continue;
    if(el.tagName==='SELECT' && ![...el.options].some(o=>o.value===val)) continue;
    if(el.type==='range' && (val<+el.min || val>+el.max)) continue;
    prefs[k]=val;
  }
  function apply() {
    for(const k of Object.keys(defaults)) {
      const el=byId('pref-'+k);
      if(el.type==='checkbox') el.checked=prefs[k]; else el.value=prefs[k];
    }
    byId('minimap').hidden=!prefs.map;
    byId('hint').hidden=!prefs.hints;
    byId('ticker').style.fontSize=prefs.captionsSize+'px';
    byId('distanceValue').textContent=prefs.distance+'%';
    byId('sizeValue').textContent=prefs.captionsSize+' px';
  }
  apply();
  byId('btnPrefs').onclick=()=>panel.showModal();
  byId('resetPrefs').onclick=()=>{Object.assign(prefs,defaults); apply(); localStorage.removeItem(key);};
  panel.oninput=({target:el})=>{
    const k=el.id.slice(5);
    if(!Object.hasOwn(defaults,k)) return;
    prefs[k]=el.type==='checkbox'?el.checked:el.type==='range'?+el.value:el.value;
    apply();
    localStorage.setItem(key,JSON.stringify(prefs));
  };
}
