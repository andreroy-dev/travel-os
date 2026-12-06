// vyago.app/setup: fills in the user's forwarding address and Gmail filter from a one-time link
// (https://vyago.app/setup?t=<token>, made by POST /users/me/forwarding/setup/link, roadmap step 1.7).
// Until those public endpoints exist, or when the link is missing or expired, the page still shows the
// generic steps. Text from the API is only ever set with textContent, and links are accepted only on
// Google's own hosts.
(function () {
  'use strict';
  var API = 'https://travel-os-mh5v.onrender.com/api/v1';
  var token = new URLSearchParams(window.location.search).get('t');
  // Keep the token out of the address bar, history and any Referer once it has been read.
  if (token && window.history.replaceState) window.history.replaceState(null, '', window.location.pathname);

  var $ = function (id) { return document.getElementById(id); };

  function status(text, tone) {
    var box = $('status');
    $('status-text').textContent = text;
    box.style.background = tone === 'ok' ? 'var(--moss-soft)' : '';
  }

  function googleUrl(value, hosts) {
    try {
      var url = new URL(value);
      if (url.protocol !== 'https:') return null;
      return hosts.some(function (h) { return url.hostname === h || url.hostname.endsWith('.' + h); }) ? url.href : null;
    } catch (e) {
      return null;
    }
  }

  function copy(text, button) {
    var done = function () {
      var label = button.textContent;
      button.textContent = 'Copied';
      setTimeout(function () { button.textContent = label; }, 1600);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  function fallbackCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); } catch (e) { /* the text stays visible to copy by hand */ }
    document.body.removeChild(area);
  }

  document.addEventListener('click', function (event) {
    var button = event.target.closest('[data-copy]');
    if (!button || button.disabled) return;
    var source = $(button.getAttribute('data-copy'));
    if (source) copy(source.textContent, button);
  });

  function setLink(id, value) {
    var href = googleUrl(value, ['mail.google.com']);
    if (href) $(id).href = href;
  }

  function render(data) {
    if (data.address) {
      $('address').textContent = data.address;
      document.querySelector('[data-copy="address"]').disabled = false;
    }
    var links = data.links || {};
    if (typeof links.forwarding === 'string') setLink('link-forwarding', links.forwarding);
    var searches = [].concat(links.search || links.searches || []);
    if (typeof searches[0] === 'string') setLink('link-search', searches[0]);

    if (data.code) {
      $('code').textContent = data.code;
      $('code-box').hidden = false;
    }
    var confirm = data.confirm_url && googleUrl(data.confirm_url, ['google.com']);
    if (confirm) {
      $('confirm-link').href = confirm;
      $('confirm-link').hidden = false;
      $('code-box').hidden = false;
    }

    var filters = Array.isArray(data.filters) ? data.filters.filter(function (f) { return typeof f === 'string'; }) : [];
    if (filters.length) {
      var holder = $('filters');
      holder.textContent = '';
      filters.forEach(function (query, index) {
        if (filters.length > 1) {
          var label = document.createElement('p');
          label.className = 'meta';
          label.textContent = 'Filter ' + (index + 1) + ' of ' + filters.length + ' (make one Gmail filter for each)';
          holder.appendChild(label);
        }
        var row = document.createElement('div');
        row.className = 'copyrow';
        var code = document.createElement('code');
        code.id = 'filter-' + index;
        code.textContent = query;
        var button = document.createElement('button');
        button.className = 'button';
        button.type = 'button';
        button.setAttribute('data-copy', code.id);
        button.textContent = 'Copy filter';
        row.appendChild(code);
        row.appendChild(button);
        holder.appendChild(row);
      });
    }

    $('filter-file').href = API + '/forwarding/setup/public/filters.xml?t=' + encodeURIComponent(token);
    $('filter-file').hidden = false;

    if (data.status === 'active') status('Forwarding is already on for this account. You’re all set.', 'ok');
    else status('Your own address and filter are filled in below. Keep the app open on your phone; it moves on as each step is done.', 'ok');
  }

  if (!token) return;
  status('Loading your details…');
  fetch(API + '/forwarding/setup/public?t=' + encodeURIComponent(token), { headers: { Accept: 'application/json' }, credentials: 'omit' })
    .then(function (response) {
      if (response.status === 404 || response.status === 401 || response.status === 410) throw new Error('expired');
      if (!response.ok) throw new Error('server');
      return response.json();
    })
    .then(render)
    .catch(function (error) {
      status(error && error.message === 'expired'
        ? 'This link has expired or was already used. In the app, tap Faster on a computer again to get a new one. The steps below still work: copy your address from the app.'
        : 'We couldn’t load your details just now. You can follow the steps below with the address shown in the app, or try the link again in a minute.');
    });
})();
