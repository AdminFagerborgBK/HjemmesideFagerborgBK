import { describe, expect, it, vi } from 'vitest';
import { cloudflareText } from '../../supabase/functions/_shared/cloudflareText.mjs';
const message=[{role:'user',content:'syntetisk test'}];
const config:Record<string,string>={FBK_AI_ENABLED:'yes',CF_AI_ACCOUNT_ID:'a'.repeat(32),CF_AI_TOKEN:'synthetic'};
const read=(key:string)=>config[key];
describe('direct cloudflare text adapter',()=>{
  it('never calls a service while disabled or without config',async()=>{
    const http=vi.fn();
    await expect(cloudflareText(message,()=>undefined,http)).rejects.toThrow();
    await expect(cloudflareText(message,k=>k==='FBK_AI_ENABLED'?'yes':undefined,http)).rejects.toThrow();
    expect(http).not.toHaveBeenCalled();
  });
  it('uses only the fixed direct endpoint and bounded model', async()=>{
    const http=vi.fn(async()=>new Response(JSON.stringify({choices:[{message:{content:'Et utkast'}}]})));
    expect(await cloudflareText(message,read,http)).toBe('Et utkast');
    expect(http.mock.calls.length).toBe(1);
    const [url,options]=http.mock.calls[0] as unknown as [string,RequestInit];
    expect(url).toBe('https://api.cloudflare.com/client/v4/accounts/'+config.CF_AI_ACCOUNT_ID+'/ai/v1/chat/completions');
    expect(options.redirect).toBe('error');
    expect(JSON.parse(options.body as string)).toMatchObject({model:'@cf/meta/llama-3.1-8b-instruct',max_tokens:2000,messages:message});
  });
  it('does not expose a provider error body',async()=>{
    const http=vi.fn(async()=>new Response('potentially sensitive response',{status:429}));
    await expect(cloudflareText(message,read,http)).rejects.toThrow('AI-tjenesten svarte med feil');
    await expect(cloudflareText(message,read,http,3001)).rejects.toThrow();
    expect(http).toHaveBeenCalledTimes(1);
  });
});
