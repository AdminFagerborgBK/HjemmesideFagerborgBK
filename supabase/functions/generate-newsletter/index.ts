import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'npm:@supabase/supabase-js@2.112.4';
import { osloWallTimeToIso } from '../_shared/osloWallTime.mjs';
import { readSportsSeason } from '../_shared/sportsSeason.ts';
import { wrapNewsletter } from '../_shared/newsletterShell.ts';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Optional body: { auto_send?: boolean, audience?: string }
    let body: any = {};
    try { body = await req.json(); } catch { /* no body */ }
    const autoSend = body?.auto_send === true;
    const audience = body?.audience ?? "all";

    // Auth: admin user, service role key, or shared cron secret
    const authHeader = req.headers.get("Authorization") || "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const secretHeader = req.headers.get("x-sync-secret");
    const cronSecrets = [
      Deno.env.get("CRON_SYNC_SECRET"),
      Deno.env.get("MATCHES_SYNC_SECRET"),
      Deno.env.get("NEWSLETTER_CRON_SECRET"),
    ].filter((s): s is string => !!s);
    const isCron =
      authHeader === `Bearer ${serviceRoleKey}` ||
      (!!secretHeader && cronSecrets.includes(secretHeader));

    if (!isCron) {
      // User-triggered, verify admin
      const supabase = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_ANON_KEY")!,
        { global: { headers: { Authorization: authHeader } } }
      );
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Unauthorized");
      const { data: isAdmin } = await serviceClient.rpc("is_admin", { _user_id: user.id });
      if (!isAdmin) throw new Error("Forbidden");
    }

    // Current month boundaries
    const now = new Date();
    const osloDate = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo'}).format(now);
    const [year, month] = osloDate.split('-').map(Number);
    const monthKey=()=> `${year}-${String(month).padStart(2,'0')}`;
    const boundary=(offset:number)=>{
      const date=new Date(Date.UTC(year,month-1+offset,1,12));
      return osloWallTimeToIso(date.toISOString().slice(0,10),'00:00');
    };
    const monthStart = boundary(0);
    const config=await readSportsSeason(serviceClient);

    // Never generate/send twice for the same month
    const { data: existingThisMonth, error: existingError } = await serviceClient
      .from("newsletters")
      .select("id, status")
      .gte("generated_at", monthStart)
      .lt('generated_at',boundary(1))
      .limit(1);
    if(existingError) throw existingError;
    if (isCron && existingThisMonth && existingThisMonth.length > 0) {
      return new Response(JSON.stringify({ success: true, skipped: true, reason: "Nyhetsbrev finnes allerede denne måneden" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const monthEnd = new Date(Date.parse(boundary(1))-1).toISOString();
    // Previous month boundaries
    const prevMonthStart = boundary(-1);
    const prevMonthEnd = new Date(Date.parse(monthStart)-1).toISOString();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const since = thirtyDaysAgo.toISOString();

    // Fetch data
    const [newsRes, matchesRes, prevMatchesRes, videosRes, upcomingMatchesRes, standingsRes, instagramRes] = await Promise.all([
      serviceClient.from("news").select("title, excerpt, slug, published_at, image_url")
        .eq("is_published", true).gte("published_at", since).order("published_at", { ascending: false }).limit(10),
      serviceClient.from("matches").select("opponent, match_date, venue, home_score, away_score, is_home, status, competition")
        .gte("match_date", monthStart).lte("match_date", monthEnd).order("match_date", { ascending: true }),
      // Previous month's results
      serviceClient.from("matches").select("opponent, match_date, venue, home_score, away_score, is_home, status, competition")
        .gte("match_date", prevMonthStart).lte("match_date", prevMonthEnd).order("match_date", { ascending: true }),
      serviceClient.from("site_videos").select("title, description, video_url, published_at")
        .eq("status", "published").gte("published_at", since).order("published_at", { ascending: false }).limit(5),
      serviceClient.from("matches").select("id")
        .gte("match_date", monthStart)
        .lt("match_date", boundary(2))
        .limit(1),
      // Current standings for Fagerborg teams
      serviceClient.from("standings").select("team_name, position, played, won, drawn, lost, goals_for, goals_against, points, league, season")
        .eq('season',String(config.season))
        .order("position", { ascending: true }),
      // Cached Instagram pictures (server-side cache, refreshed by the admin feed page)
      serviceClient.from("instagram_feed_cache").select("posts").eq("account", "fagerborg_bk").maybeSingle(),
    ]);
    for (const result of [newsRes,matchesRes,prevMatchesRes,videosRes,upcomingMatchesRes,standingsRes,instagramRes]) if(result.error) throw result.error;

    const news = newsRes.data || [];
    const matches = matchesRes.data || [];
    const prevMatches = (prevMatchesRes.data || []).filter((m: any) => m.home_score !== null);
    const videos = videosRes.data || [];
    const hasUpcomingMatches = (upcomingMatchesRes.data || []).length > 0;
    const standings = standingsRes.data || [];

    // Club pictures for the newsletter backgrounds: this month's news photos
    // first (the same pictures shown on the homepage), then the cached
    // Instagram feed, then match-video thumbnails. Missing or expired links
    // simply fall back to the solid blue wall in the template.
    const youTubeThumb = (url: string | null) => {
      const m = String(url ?? "").match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|live\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]+)/);
      return m ? `https://img.youtube.com/vi/${m[1]}/hqdefault.jpg` : null;
    };
    const instagramPosts = Array.isArray((instagramRes.data as any)?.posts) ? (instagramRes.data as any).posts : [];
    const photoCandidates: string[] = [];
    const addPhoto = (value: unknown) => {
      const url = String(value ?? "");
      if (/^https:\/\//i.test(url) && !photoCandidates.includes(url)) photoCandidates.push(url);
    };
    for (const item of news) addPhoto(item.image_url);
    for (const post of instagramPosts) if (!post?.is_video) addPhoto(post?.image_url);
    for (const video of videos) addPhoto(youTubeThumb(video.video_url));
    const heroPhoto = photoCandidates[0] ?? null;
    const dividerPhoto = photoCandidates.find((url) => url !== heroPhoto) ?? null;

    // Find Fagerborg in standings
    const fbStandings = standings.filter((s: any) => 
      s.team_name?.toLowerCase().includes("fagerborg")
    );

    // Skip newsletter during summer break
    const currentMonth = month-1;
    const isSummerMonth = currentMonth >= 5 && currentMonth <= 7;
    if (isCron && isSummerMonth && !hasUpcomingMatches && news.length === 0) {
      return new Response(JSON.stringify({ success: true, skipped: true, reason: "Sommerferie – ingen kamper eller nyheter" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const monthName = now.toLocaleDateString("nb-NO", {timeZone:'Europe/Oslo', month: "long", year: "numeric" });
    const prevMonthName = new Date(prevMonthStart).toLocaleDateString("nb-NO", {timeZone:'Europe/Oslo', month: "long" });

    const formatMatch = (m: any) => {
      const score = m.home_score !== null ? `${m.home_score}-${m.away_score}` : "Ikke spilt ennå";
      const dateStr = new Date(m.match_date).toLocaleDateString("nb-NO", {timeZone:'Europe/Oslo', day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
      return `- ${dateStr}: ${m.is_home ? "Fagerborg" : m.opponent} vs ${m.is_home ? m.opponent : "Fagerborg"} (${m.venue}) – ${score} [${m.competition}]`;
    };

    const prompt = `Du er nyhetsbrev-redaktør for Fagerborg BK, en fotballklubb i Oslo.
Lag innholdet til nyhetsbrevet for ${monthName}. Skriv på norsk, kort og engasjerende, med en varm og personlig tone som at man hører fra naboklubben.

RAMMEN OM INNHOLDET blir laget automatisk av koden:
- Header med klubblogo, "Fagerborg BK" og "Nyhetsbrev · ${monthName}" over et bakgrunnsbilde av klubbens egne fotballbilder.
- Et stille bildefelt mellom teksten og bunnen, med et annet klubbilde.
- Footer med "Følg oss" (Facebook, Instagram, TikTok, YouTube), klubbadresse og avmeldingslenke.
Skriv derfor KUN selve innholdet som ren HTML.
- Ikke bruk <html>, <head>, <body>, <table>, <div>, <style>, <script>, <img> eller CSS-klasser.
- Ikke lag header, footer, logo, sosiale medier eller avmeldingslenke.
- Bruk bare <h2>, <p>, <ul>, <li>, <a>, <strong>, <em> og <hr>.
- Gi alle overskrifter og avsnitt inline styles:
  overskrift: <h2 style="font-family:Montserrat,Arial,sans-serif;font-size:18px;line-height:24px;color:#1a2b4a;margin:22px 0 8px;">...</h2>
  brødtekst: <p style="font-family:Arial,sans-serif;font-size:15px;line-height:23px;color:#1f2937;margin:0 0 12px;">...</p>
  lenke: <a href="..." style="color:#1a2b4a;font-weight:bold;">...</a>
- Bruk https://www.fagerborgbk.no som base-URL for lenker, og lenk nyheter til /nyheter/<slug>.

Siste nyheter:
${news.map(n => `- "${n.title}" (${n.published_at?.slice(0,10)}): ${n.excerpt || ""} [/nyheter/${n.slug}]`).join("\n")}

Resultater fra ${prevMonthName}:
${prevMatches.length > 0 ? prevMatches.map(formatMatch).join("\n") : "Ingen kamper forrige måned."}

Kamper denne måneden (${monthName}, kronologisk rekkefølge):
${matches.length > 0 ? matches.map(formatMatch).join("\n") : "Ingen kamper denne måneden."}

Tabellplassering:
${fbStandings.length > 0 ? fbStandings.map((s: any) => `- ${s.team_name} i ${s.league} (${s.season}): ${s.position}. plass – ${s.played} kamper, ${s.won}S/${s.drawn}U/${s.lost}T, ${s.goals_for}-${s.goals_against}, ${s.points} poeng`).join("\n") : "Tabelldata ikke tilgjengelig."}

Siste videoer:
${videos.map(v => `- "${v.title}": ${v.description || ""} [${v.video_url}]`).join("\n")}

${news.length === 0 && matches.length === 0 && prevMatches.length === 0 && videos.length === 0 ? (currentMonth === 11 ? "Det har vært en rolig måned. Lag et kort nyhetsbrev som ønsker leserne en fin adventstid og en god jul, og ser frem mot neste sesong." : currentMonth === 0 ? "Det har vært en rolig måned. Lag et kort nyhetsbrev som ønsker leserne et godt nytt år og ser frem mot neste sesong." : "Det har vært en rolig måned. Lag et kort nyhetsbrev som ser fremover.") : ""}

Vis kampene i kronologisk rekkefølge (tidligst dato først). Skill mellom spilte kamper (vis resultat) og kommende kamper.
Inkluder en seksjon med forrige måneds resultater og en seksjon med tabellplassering med kort kommentar.
Returner KUN HTML-koden for innholdet, ingen markdown-formatering rundt.`;

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: "Du genererer HTML-nyhetsbrev for en norsk fotballklubb. Returner kun ren HTML." },
          { role: "user", content: prompt },
        ],
      }),
    });

    if (!aiRes.ok) {
      const errText = await aiRes.text();
      console.error("AI error:", aiRes.status, errText);
      throw new Error(`AI gateway error: ${aiRes.status}`);
    }

    const aiData = await aiRes.json();
    let content: string = aiData.choices?.[0]?.message?.content || "";
    // Strip markdown code fences if present
    content = content.replace(/^```html\n?/i, "").replace(/\n?```$/i, "").trim();

    // The model sometimes returns a whole document anyway; keep only the body content
    const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(content);
    if (bodyMatch) content = bodyMatch[1];
    content = content
      .replace(/<head[\s\S]*?<\/head>/gi, "")
      .replace(/<\/?(?:html|head|body|!doctype)[^>]*>/gi, "");

    // The club's own pictures are placed by the template, never invented by the model
    content = content.replace(/<img\b[^>]*>/gi, "");

    const html = wrapNewsletter(content, monthName, heroPhoto, dividerPhoto);

    const subject = `Fagerborg BK – Nyhetsbrev ${monthName}`;

    // Save draft
    const { data: newsletter, error: insertErr } = await serviceClient
      .from("newsletters")
      .insert({ subject, body_html: html, status: "draft", automatic_month:isCron?monthKey():null })
      .select()
      .single();

    if (insertErr?.code==='23505' && isCron) return new Response(JSON.stringify({success:true,skipped:true,reason:'Månedens automatiske utkast finnes allerede'}),{headers:{...corsHeaders,'Content-Type':'application/json'}});
    if (insertErr) throw insertErr;

    // Automatic send (first Monday of the month)
    let sendResult: any = null;
    if (autoSend) {
      try {
        const sendRes = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-newsletter`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ newsletter_id: newsletter.id, audience }),
        });
        sendResult = await sendRes.json().catch(() => null);
        if (!sendRes.ok || sendResult?.success!==true) throw new Error(`Automatisk utsending feilet [${sendRes.status}]: ${JSON.stringify(sendResult)}`);
      } catch (e) {
        throw e;
      }
    }

    // Send admin notification email. Wait briefly so the provider rate limit
    // (10 req/s) has recovered after the member batch, retry once on 429, and
    // never fail the run because of this optional notice.
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    if (RESEND_API_KEY) {
      try {
        const sentOk = sendResult?.success === true;
        const payload = JSON.stringify({
            from: "Fagerborg BK <noreply@support.fagerborgbk.no>",
            to: ["post@fagerborgbk.no"],
            subject: autoSend
              ? (sentOk ? `📬 Nyhetsbrev sendt ut: ${subject}` : `⚠️ Automatisk nyhetsbrev feilet: ${subject}`)
              : `📰 Nyhetsbrev-utkast klart: ${subject}`,
            html: autoSend
              ? (sentOk
                  ? `<p>Månedens nyhetsbrev ble generert og sendt automatisk til ${sendResult?.sent_count ?? 0} mottakere.</p>
<p>Se det i <a href="https://fagerborgbk.lovable.app/admin/newsletters">admin-panelet</a>.</p>`
                  : `<p>Månedens nyhetsbrev ble generert, men den automatiske utsendingen feilet.</p>
<p>Utkastet ligger klart i <a href="https://fagerborgbk.lovable.app/admin/newsletters">admin-panelet</a> for manuell sending.</p>`)
              : `<p>Et nytt nyhetsbrev-utkast er generert og venter på godkjenning.</p>
<p>Gå til <a href="https://fagerborgbk.lovable.app/admin/newsletters">admin-panelet</a> for å se og sende det.</p>`,
          });
        const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
        if (autoSend) await wait(1500);
        let notification: Response | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          notification = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${RESEND_API_KEY}`,
              "Content-Type": "application/json",
              "Idempotency-Key": `newsletter-admin-${newsletter.id}`,
            },
            body: payload,
          });
          if (notification.status !== 429) break;
          await wait(2000 * (attempt + 1));
        }
        if (!notification?.ok) console.error(`Adminvarsel feilet [${notification?.status}]`);
      } catch {
        console.error("Adminvarsel kunne ikke sendes");
      }
    }

    return new Response(JSON.stringify({ success: true, newsletter, auto_send: autoSend, send: sendResult }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e: any) {
    console.error("generate-newsletter error:", e);
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
