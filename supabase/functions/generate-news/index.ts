import { cloudflareText } from '../_shared/cloudflareText.mjs';
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Require admin authentication to prevent unauthorized AI usage
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const token = authHeader.replace('Bearer ', '');
    const { data: userData, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userData?.user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: isAdmin, error: roleError } = await supabase.rpc('is_admin', {
      _user_id: userData.user.id,
    });
    if (roleError || !isAdmin) {
      return new Response(
        JSON.stringify({ error: 'Forbidden' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { keywords, category } = await req.json();

    if (!keywords || keywords.trim() === '') {
      return new Response(
        JSON.stringify({ error: 'Keywords are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const systemPrompt = `Du er en sportsreporter for Fagerborg BK, en fotballklubb i Oslo, Norge. 
Din oppgave er å skrive engasjerende nyhetsartikler basert på stikkord.

Regler:
- Skriv på norsk bokmål
- Vær entusiastisk men profesjonell
- Fokuser på klubben og laget
- Bruk en faktisk og informativ tone
- Unngå å dikte opp spesifikke spillernavn med mindre de er nevnt i stikkordene
- Inkluder relevant kontekst om serien/turneringen hvis passende

Returner et JSON-objekt med følgende struktur:
{
  "title": "Overskrift på 5-10 ord",
  "excerpt": "Kort sammendrag på 1-2 setninger (maks 200 tegn)",
  "content": "Full artikkel på 200-400 ord"
}`;

    const userPrompt = `Skriv en nyhetsartikkel for Fagerborg BK basert på disse stikkordene: ${keywords}
${category ? `Kategori: ${category}` : ''}

Returner KUN et gyldig JSON-objekt, ingen annen tekst.`;

    const content = await cloudflareText([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ], name => Deno.env.get(name), fetch, 2000);

    // Parse the JSON response
    let article;
    try {
      // Remove markdown code blocks if present
      const cleanContent = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      article = JSON.parse(cleanContent);
    } catch (parseError) {
      console.error('Failed to parse generated content');
      return new Response(
        JSON.stringify({ error: 'Failed to parse generated content' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }



    return new Response(
      JSON.stringify({ 
        success: true, 
        article: {
          title: article.title,
          excerpt: article.excerpt,
          content: article.content,
        }
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error: unknown) {
    console.error('Error generating news:', error);
    const errorMessage = error instanceof Error ? error.message : 'Internal server error';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
