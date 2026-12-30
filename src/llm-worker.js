// Both backends run locally. Only model assets are downloaded by WebLLM.
// Ollama always targets loopback, never an endpoint supplied by another player.
let engine, ollama;
const local = 'http://127.0.0.1:11434/api/';
const model = 'gemma3:1b';
onmessage = async ({data:m}) => {
  try {
    if (m.t === 'init') {
      ollama = m.engine === 'ollama';
      if (ollama) {
        const res = await fetch(local+'tags',{signal:AbortSignal.timeout(3500)});
        if (!(await res.json()).models.some(item => item.name === model)) throw Error('Missing Gemma');
      } else {
        const webllm = await import(m.cdn);
        engine = await webllm.CreateMLCEngine(m.model, {
          initProgressCallback: p => postMessage({t:'progress',p:p.progress}),
        });
      }
      postMessage({t:'ready'});
    } else if (m.t === 'gen') {
      let text;
      if (ollama) {
        const res = await fetch(local+'chat',{
          method:'POST', headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(6000),
          body:JSON.stringify({model,stream:false,format:{type:"integer",enum:Array.from({length:m.count},(_,i)=>i+1)},messages:m.messages,options:{num_predict:8,temperature:0.25}}),
        });
        text = (await res.json()).message?.content;
      } else {
        const res = await engine.chat.completions.create({messages:m.messages,max_tokens:4,temperature:0.25});
        text = res.choices[0].message.content;
      }
      postMessage({t:'line',id:m.id,text});
    }
  } catch { postMessage({t:'fail'}); }
};
