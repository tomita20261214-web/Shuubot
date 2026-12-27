const original = {
  async fetch(request, env) {
    if (request.method === 'GET') return new Response('AI Worker is running');
    if (request.method !== 'POST') return new Response('Method not allowed', {status:405});
    if (!env.ACCESS_TOKEN || request.headers.get('Authorization') !== `Bearer ${env.ACCESS_TOKEN}`) return new Response('Unauthorized', {status:401});
    try {
      const {ai='gemini', message} = await request.json();
      const providers = {
        gemini: {url:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key:env.GEMINI_API_KEY, model:env.GEMINI_MODEL},
        grok: {url:'https://api.x.ai/v1/chat/completions', key:env.GROK_API_KEY, model:env.GROK_MODEL},
        chatgpt: {url:'https://api.openai.com/v1/chat/completions', key:env.OPENAI_API_KEY, model:env.OPENAI_MODEL}
      };
      const config = Object.hasOwn(providers, ai) ? providers[ai] : null;
      if (!config?.key || !config.model || typeof message !== 'string' || !message.trim()) return Response.json({error:'AI configuration or message is missing'}, {status:400});
      const response = await fetch(config.url, {method:'POST', headers:{Authorization:`Bearer ${config.key}`, 'Content-Type':'application/json'}, body:JSON.stringify({model:config.model,messages:[{role:'system',content:'日本語で自然に、親しみやすく会話してください。'},{role:'user',content:message}]})});
      if (!response.ok) return Response.json({error:'AI connection failed',ai,status:response.status},{status:502});
      const data = await response.json();
      return Response.json({ai,reply:data.choices?.[0]?.message?.content || ''});
    } catch { return Response.json({error:'Request failed'},{status:500}); }
  }
};

async function telegram(env, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/${method}`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if (!r.ok) throw new Error('Telegram API failed');
  return r.json();
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/telegram/setup') {
      if (request.method !== 'POST' || !env.ACCESS_TOKEN || request.headers.get('Authorization') !== `Bearer ${env.ACCESS_TOKEN}`) return new Response('Unauthorized',{status:401});
      if (!env.TELEGRAM_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET) return new Response('Missing configuration',{status:503});
      try { return Response.json(await telegram(env,'setWebhook',{url:url.origin+'/telegram',secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:['message']})); } catch { return new Response('Setup failed',{status:502}); }
    }
    if (url.pathname !== '/telegram') return original.fetch(request,env);
    if (request.method !== 'POST' || !env.TELEGRAM_WEBHOOK_SECRET || request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) return new Response('Unauthorized',{status:401});
    const update = await request.json().catch(()=>null);
    const m = update?.message;
    if (!m || m.chat?.type !== 'private' || typeof m.text !== 'string') return new Response('OK');
    if (!env.TELEGRAM_CHAT_ID || String(m.chat.id) !== String(env.TELEGRAM_CHAT_ID)) return new Response('OK');
    ctx.waitUntil((async()=>{
      let reply = '接続できたよ。AIの設定はまだ確認が必要だよ。';
      if (m.text !== '/start' && env.ACCESS_TOKEN) {
        const r = await original.fetch(new Request(url.origin,{method:'POST',headers:{Authorization:`Bearer ${env.ACCESS_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({ai:env.TELEGRAM_AI || 'gemini',message:m.text})}),env);
        if (r.ok) reply = (await r.json()).reply || reply;
      }
      await telegram(env,'sendMessage',{chat_id:m.chat.id,text:reply.slice(0,4000)});
    })().catch(()=>console.error('Telegram reply failed')));
    return new Response('OK');
  }
};
