export default {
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
