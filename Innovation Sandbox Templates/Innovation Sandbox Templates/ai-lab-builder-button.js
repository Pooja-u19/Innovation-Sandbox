/**
 * AI Lab Builder button injection
 *
 * Adds a context-aware button next to "Login to account" on every AI lab
 * lease card in the ISB UI. Two lease templates are supported:
 *
 *   - "AI Lab Sandbox"          -> "Open AI Lab Builder"   (Full Build)
 *   - "AI Permissions Sandbox"  -> "Open AI Permissions"   (Permissions Only)
 *
 * Both buttons open the same WebUI; the permissions one appends
 * ?mode=policy-only so the form preselects that mode.
 *
 * Loaded as an EXTERNAL script from index.html because the ISB UI has a
 * Content Security Policy that forbids inline <script> blocks.
 *
 * To remove this feature:
 *   1. Delete this file from the S3 bucket
 *   2. Remove the <script src="/ai-lab-builder-button.js"></script> line
 *      from index.html
 *   3. Invalidate /index.html in CloudFront
 */

(function () {
  // ============================================================
  // EDIT THIS URL to match your AILabBuilder stack's WebUIUrl output
  // ============================================================
  var AI_LAB_BUILDER_URL = 'https://5hpq8ovo05.execute-api.ap-south-1.amazonaws.com/prod/';

  // Each entry maps a lease template name -> the button to inject for that
  // card. To support a third template, add another entry.
  var TEMPLATES = [
    {
      leaseName: 'AI Lab Sandbox',
      buttonText: 'Open AI Lab Builder',
      url: AI_LAB_BUILDER_URL,
    },
    {
      leaseName: 'AI Permissions Sandbox',
      buttonText: 'Open AI Permissions',
      url: AI_LAB_BUILDER_URL + (AI_LAB_BUILDER_URL.indexOf('?') === -1 ? '?' : '&') + 'mode=policy-only',
    },
  ];

  var LOGIN_BUTTON_TEXT = 'Login to account';
  var INJECTED_CLASS = 'ai-lab-builder-injected-btn';

  function addAIButton() {
    var loginButtons = document.querySelectorAll('button, a');
    for (var i = 0; i < loginButtons.length; i++) {
      var loginEl = loginButtons[i];
      if (!loginEl.textContent) continue;
      if (loginEl.textContent.trim().indexOf(LOGIN_BUTTON_TEXT) === -1) continue;

      // Walk up the DOM tree to find the enclosing lease card and check
      // which template name it contains. The TEMPLATES list is ordered
      // most-specific-first ("AI Permissions Sandbox" before "AI Lab
      // Sandbox") so a substring match on "AI Lab Sandbox" inside an
      // "AI Permissions Sandbox" card never wins.
      var card = null;
      var matchedTemplate = null;
      var node = loginEl;
      for (var hops = 0; hops < 10 && node; hops++) {
        node = node.parentElement;
        if (!node || !node.textContent) continue;
        for (var t = 0; t < TEMPLATES.length; t++) {
          if (node.textContent.indexOf(TEMPLATES[t].leaseName) !== -1) {
            card = node;
            matchedTemplate = TEMPLATES[t];
            break;
          }
        }
        if (matchedTemplate) break;
      }
      if (!matchedTemplate) continue;

      // Skip if we already injected a button for this card
      if (card.querySelector('.' + INJECTED_CLASS)) continue;

      // Build the new button
      var btn = document.createElement('a');
      btn.className = INJECTED_CLASS;
      btn.href = matchedTemplate.url;
      btn.target = '_blank';
      btn.rel = 'noopener noreferrer';
      btn.textContent = matchedTemplate.buttonText;
      btn.style.cssText = [
        'display:inline-block',
        'margin-right:8px',
        'padding:6px 14px',
        'border:1px solid #0972d3',
        'border-radius:16px',
        'color:#0972d3',
        'text-decoration:none',
        'font-size:14px',
        'background:#fff',
        'cursor:pointer',
        'font-family:inherit',
        'vertical-align:middle'
      ].join(';');
      btn.onmouseover = function () { this.style.background = '#f0f7ff'; };
      btn.onmouseout = function () { this.style.background = '#fff'; };

      // Insert the new button BEFORE the Login to account button
      loginEl.parentNode.insertBefore(btn, loginEl);
    }
  }

  // React re-renders the page asynchronously; watch for DOM changes and
  // re-run the injection. Deduplication is handled by the INJECTED_CLASS
  // check above.
  var observer = new MutationObserver(function () { addAIButton(); });
  observer.observe(document.body, { childList: true, subtree: true });

  // Also run once on initial load
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', addAIButton);
  } else {
    addAIButton();
  }
})();
