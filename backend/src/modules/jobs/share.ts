export function renderJobSharePage(jobId: string) {
  const appLink = `bulao://jobs/${encodeURIComponent(jobId)}`;
  const encodedAppLink = JSON.stringify(appLink);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#073f30" />
    <meta name="description" content="A friend shared a job on Bulao. Open Bulao to view the job." />
    <meta property="og:title" content="A job was shared with you · Bulao" />
    <meta property="og:description" content="Open this job in Bulao to see the full details." />
    <title>A job was shared with you · Bulao</title>
    <style>
      * { box-sizing: border-box; }
      body {
        min-height: 100vh;
        margin: 0;
        padding: max(24px, env(safe-area-inset-top)) 18px max(24px, env(safe-area-inset-bottom));
        display: grid;
        place-items: center;
        background: radial-gradient(ellipse at 50% -15%, #d9eee0 0, #f3f8f4 42%, #f7f8f7 76%);
        color: #14251d;
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      main { width: min(100%, 430px); }
      .brand { display: flex; justify-content: center; margin-bottom: 18px; color: #073f30; font-size: 23px; font-weight: 850; letter-spacing: -1px; }
      .card { padding: 28px 24px 22px; border: 1px solid #dfebe2; border-radius: 26px; background: rgba(255,255,255,.94); box-shadow: 0 18px 48px rgba(14, 50, 34, .10); text-align: center; }
      .icon { width: 56px; height: 56px; margin: 0 auto 16px; display: grid; place-items: center; border: 1px solid #d8eade; border-radius: 19px; background: #edf7ef; color: #0b684b; }
      h1 { margin: 0; color: #13271d; font-size: clamp(23px, 7vw, 29px); line-height: 1.15; letter-spacing: -.8px; }
      .intro { margin: 10px 0 21px; color: #637469; font-size: 14px; line-height: 1.55; }
      .button { min-height: 50px; display: flex; align-items: center; justify-content: center; gap: 9px; padding: 0 16px; border-radius: 15px; background: #087653; color: white; font-size: 14px; font-weight: 800; text-decoration: none; box-shadow: 0 7px 16px rgba(8,118,83,.2); }
      .install { margin-top: 18px; padding: 15px; border: 1px solid #e2ebe4; border-radius: 16px; background: #f7faf7; text-align: left; }
      .install[hidden] { display: none !important; }
      .install-title { display: flex; align-items: center; gap: 7px; color: #214233; font-size: 13px; font-weight: 800; }
      .install p { margin: 7px 0 0; color: #68786e; font-size: 12px; line-height: 1.5; }
      .install-soon { display: inline-flex; margin-top: 11px; padding: 5px 9px; border-radius: 9px; background: #eaf2ec; color: #526b5b; font-size: 10px; font-weight: 800; letter-spacing: .3px; }
      footer { margin-top: 16px; color: #809087; font-size: 11px; line-height: 1.5; text-align: center; }
      @media (max-width: 360px) { .card { padding: 24px 18px 18px; } }
    </style>
  </head>
  <body>
    <main>
      <div class="brand" aria-label="Bulao">Bulao</div>
      <section class="card" aria-labelledby="title">
        <div class="icon" aria-hidden="true">
          <svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2"/></svg>
        </div>
        <h1 id="title">A friend shared a job</h1>
        <p class="intro">Open Bulao to see the job overview, schedule, pay and location details.</p>
        <a class="button" href="${appLink}" id="open-app">
          Open job in Bulao
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg>
        </a>
        <div class="install" id="install-prompt" role="status" aria-live="polite" hidden>
          <div class="install-title"><span aria-hidden="true">✦</span> Install Bulao to view this job</div>
          <p>Bulao isn’t in the app stores yet. Ask the person who shared this link for an early-access install.</p>
          <span class="install-soon">STORE LINKS COMING SOON</span>
        </div>
      </section>
      <footer>Local work, made easier.<br />Shared safely with Bulao.</footer>
    </main>
    <script>
      (function () {
        var appLink = ${encodedAppLink};
        var openedApp = false;
        var prompt = document.getElementById('install-prompt');
        document.addEventListener('visibilitychange', function () {
          if (document.hidden) openedApp = true;
        });
        window.addEventListener('pagehide', function () { openedApp = true; });
        window.setTimeout(function () {
          if (!openedApp) window.location.href = appLink;
        }, 250);
        window.setTimeout(function () {
          if (!openedApp) prompt.hidden = false;
        }, 1500);
      })();
    </script>
  </body>
</html>`;
}
