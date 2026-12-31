import {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
} from "./auth.ts";

function scriptValue(value: string): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

export function oauthConsentResponse(): Response {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? DEFAULT_SUPABASE_URL;
  const publishableKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Authorize NeuralSynch</title>
  <style>
    :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 1rem; box-sizing: border-box; background: #07100f; color: #e8f5f1; }
    main { width: min(94vw, 34rem); padding: 1.5rem; box-sizing: border-box; border: 1px solid #23534a; border-radius: 1rem; background: #0d1b19; box-shadow: 0 1.5rem 4rem #0008; }
    h1 { margin: 0 0 .5rem; font-size: 1.45rem; }
    p { color: #b8cdc8; line-height: 1.5; }
    label { display: grid; gap: .4rem; margin: .8rem 0; color: #d8e9e5; font-size: .95rem; }
    input { box-sizing: border-box; width: 100%; padding: .78rem; font-size: 16px; border: 1px solid #38675f; border-radius: .55rem; background: #07100f; color: #fff; }
    button { min-height: 44px; padding: .78rem 1rem; font-size: .98rem; border: 0; border-radius: .55rem; font-weight: 700; cursor: pointer; }
    button.primary { background: #58d5b5; color: #06201a; }
    button.secondary { background: #243c37; color: #e8f5f1; }
    button:disabled { opacity: .55; cursor: wait; }
    .actions { display: flex; flex-wrap: wrap; gap: .7rem; margin-top: 1.2rem; }
    .hidden { display: none; }
    .details { padding: .9rem; border-radius: .6rem; background: #07100f; }
    .account-pill { margin: .75rem 0; padding: .75rem .9rem; border-radius: .6rem; background: #102623; border: 1px solid #2b6258; font-size: .92rem; color: #d8e9e5; }
    .error { color: #ffb9b9; white-space: pre-wrap; }
    .muted { font-size: .88rem; color: #8eaaa3; }
  </style>
</head>
<body>
  <main>
    <h1>Authorize NeuralSynch</h1>
    <p id="status">Checking this authorization request…</p>
    <section id="account-switch" class="hidden">
      <div class="account-pill">
        Currently signed in as <strong id="current-email"></strong>
      </div>
      <p class="muted">Continue with this NeuralSynch account, or switch to a different subscriber account before approving.</p>
      <div class="actions">
        <button id="continue-account" class="primary" type="button">Continue</button>
        <button id="switch-account-pre" class="secondary" type="button">Switch account</button>
      </div>
    </section>
    <form id="login" class="hidden">
      <p>Sign in to the staging NeuralSynch account that should authorize this client.</p>
      <label>Email<input id="email" type="email" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>
      <label>Password<input id="password" type="password" autocomplete="current-password" required></label>
      <button class="primary" type="submit">Sign in</button>
    </form>
    <section id="consent" class="hidden">
      <div class="account-pill">
        Signed in as <strong id="consent-email"></strong>
      </div>
      <div class="details">
        <strong id="client-name">MCP client</strong>
        <p id="client-detail"></p>
        <p id="scope-detail" class="muted"></p>
      </div>
      <div class="actions">
        <button id="approve" class="primary" type="button">Approve</button>
        <button id="deny" class="secondary" type="button">Deny</button>
        <button id="switch-account-post" class="secondary" type="button">Switch account</button>
      </div>
    </section>
    <p id="error" class="error"></p>
  </main>
  <script type="module" nonce="${nonce}">
    import { createClient } from "https://esm.sh/@supabase/supabase-js@2.114.0";

    const supabase = createClient(${scriptValue(supabaseUrl)}, ${
    scriptValue(publishableKey)
  }, {
      auth: { persistSession: true, detectSessionInUrl: true, autoRefreshToken: true }
    });
    const authorizationId = new URL(location.href).searchParams.get("authorization_id");
    const status = document.querySelector("#status");
    const errorBox = document.querySelector("#error");
    const accountSwitch = document.querySelector("#account-switch");
    const currentEmail = document.querySelector("#current-email");
    const continueAccount = document.querySelector("#continue-account");
    const switchAccountPre = document.querySelector("#switch-account-pre");
    const switchAccountPost = document.querySelector("#switch-account-post");
    const consentEmail = document.querySelector("#consent-email");
    const login = document.querySelector("#login");
    const consent = document.querySelector("#consent");
    const approve = document.querySelector("#approve");
    const deny = document.querySelector("#deny");

    function showError(error) {
      errorBox.textContent = error instanceof Error ? error.message : String(error);
    }

    function setBusy(value) {
      approve.disabled = value;
      deny.disabled = value;
      continueAccount.disabled = value;
      switchAccountPre.disabled = value;
      switchAccountPost.disabled = value;
    }

    async function signOutToLogin() {
      setBusy(true);
      errorBox.textContent = "";
      try {
        await supabase.auth.signOut({ scope: "local" });
        document.querySelector("#email").value = "";
        document.querySelector("#password").value = "";
        accountSwitch.classList.add("hidden");
        consent.classList.add("hidden");
        login.classList.remove("hidden");
        status.textContent = "Signed out. Sign in with the staging NeuralSynch account you want to connect.";
      } catch (error) {
        showError(error);
      } finally {
        setBusy(false);
      }
    }

    async function loadAuthorization(bindImmediately = false) {
      errorBox.textContent = "";
      if (!authorizationId) throw new Error("Missing authorization_id.");
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) {
        status.textContent = "Sign in to your staging NeuralSynch account to continue.";
        accountSwitch.classList.add("hidden");
        login.classList.remove("hidden");
        consent.classList.add("hidden");
        return;
      }

      const signedInEmail = sessionData.session.user?.email || "your signed-in account";
      if (!bindImmediately) {
        currentEmail.textContent = signedInEmail;
        continueAccount.textContent = "Continue as " + signedInEmail;
        status.textContent = "Confirm which NeuralSynch staging account should authorize this app.";
        accountSwitch.classList.remove("hidden");
        login.classList.add("hidden");
        consent.classList.add("hidden");
        return;
      }

      const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
      if (error) throw error;
      if (!("authorization_id" in data)) {
        location.assign(data.redirect_url);
        return;
      }

      const client = data.client ?? data.oauth_client ?? {};
      const scopes = data.scopes ?? data.scope ?? [];
      consentEmail.textContent = signedInEmail;
      document.querySelector("#client-name").textContent = client.name ?? client.client_name ?? "MCP client";
      document.querySelector("#client-detail").textContent =
        "This client is requesting access to the NeuralSynch intelligence bound to your authenticated identity.";
      document.querySelector("#scope-detail").textContent = Array.isArray(scopes) && scopes.length
        ? "Requested scopes: " + scopes.join(", ")
        : "Requested access is constrained by NeuralSynch tenant isolation and row-level security.";
      status.textContent = "Review and approve this request only if you initiated it.";
      accountSwitch.classList.add("hidden");
      login.classList.add("hidden");
      consent.classList.remove("hidden");
    }

    continueAccount.addEventListener("click", async () => {
      setBusy(true);
      try {
        await loadAuthorization(true);
      } catch (error) {
        showError(error);
      } finally {
        setBusy(false);
      }
    });

    switchAccountPre.addEventListener("click", () => {
      void signOutToLogin();
    });

    switchAccountPost.addEventListener("click", () => {
      void signOutToLogin();
    });

    login.addEventListener("submit", async (event) => {
      event.preventDefault();
      errorBox.textContent = "";
      const button = login.querySelector("button");
      button.disabled = true;
      try {
        const { error } = await supabase.auth.signInWithPassword({
          email: document.querySelector("#email").value.trim(),
          password: document.querySelector("#password").value,
        });
        if (error) throw error;
        await loadAuthorization(true);
      } catch (error) {
        showError(error);
      } finally {
        button.disabled = false;
      }
    });

    approve.addEventListener("click", async () => {
      setBusy(true);
      try {
        const { data, error } = await supabase.auth.oauth.approveAuthorization(authorizationId);
        if (error) throw error;
        location.assign(data.redirect_url);
      } catch (error) {
        showError(error);
        setBusy(false);
      }
    });

    deny.addEventListener("click", async () => {
      setBusy(true);
      try {
        const { data, error } = await supabase.auth.oauth.denyAuthorization(authorizationId);
        if (error) throw error;
        location.assign(data.redirect_url);
      } catch (error) {
        showError(error);
        setBusy(false);
      }
    });

    loadAuthorization(false).catch(showError);
  </script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        `default-src 'none'; script-src 'nonce-${nonce}' https://esm.sh; connect-src ${supabaseUrl}; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
    },
  });
}
