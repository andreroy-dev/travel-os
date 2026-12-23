/* The "Join the waitlist" popup. Any link with data-waitlist opens it; without JavaScript the link's own href is used. */
(function () {
  'use strict';
  if (!('HTMLDialogElement' in window)) return;
  var MESSAGES = {
    email: 'Check the email address and try again.',
    busy: 'Too many tries just now. Wait a minute and try again.',
    manual: 'We couldn\'t add this address automatically. Write to support@vyago.app and we\'ll add you.',
    other: 'Something went wrong and you haven\'t been added. Try again, or write to support@vyago.app.'
  };
  var dialog, form, input, error, submit, label, done, doneText, busy = false;

  var build = function () {
    dialog = document.createElement('dialog');
    dialog.className = 'waitlist';
    dialog.setAttribute('aria-labelledby', 'waitlist-title');
    dialog.innerHTML =
      '<button class="waitlist-close" type="button" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '<form novalidate>' +
      '<h2 id="waitlist-title">Join the waitlist</h2>' +
      '<p>Leave your email and we\'ll write to you when there\'s a place for you on Vyago.</p>' +
      '<label for="waitlist-email">Email</label>' +
      '<input id="waitlist-email" name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" maxlength="254" placeholder="you@example.com" aria-describedby="waitlist-error" required>' +
      '<div class="waitlist-extra" aria-hidden="true"><label>Website<input name="website" type="text" tabindex="-1" autocomplete="off"></label></div>' +
      '<p class="waitlist-error" id="waitlist-error" role="alert"></p>' +
      '<button class="btn moss" type="submit"><span class="waitlist-label">Join the waitlist</span></button>' +
      '<p class="waitlist-note">We only use it to tell you about Vyago. <a href="/privacy/">Privacy policy</a></p>' +
      '</form>' +
      '<div class="waitlist-done" tabindex="-1" hidden>' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' +
      '<h2>You\'re on the list</h2><p></p><button class="btn light" type="button">Done</button></div>';
    document.body.appendChild(dialog);
    form = dialog.querySelector('form');
    input = form.elements.email;
    error = dialog.querySelector('.waitlist-error');
    submit = form.querySelector('[type="submit"]');
    label = dialog.querySelector('.waitlist-label');
    done = dialog.querySelector('.waitlist-done');
    doneText = done.querySelector('p');

    var close = function () { dialog.close(); };
    dialog.querySelector('.waitlist-close').addEventListener('click', close);
    done.querySelector('button').addEventListener('click', close);
    // A press that starts and ends on the backdrop closes it; selecting text and letting go outside doesn't.
    var pressedBackdrop = false;
    dialog.addEventListener('pointerdown', function (e) { pressedBackdrop = e.target === dialog; });
    dialog.addEventListener('click', function (e) { if (e.target === dialog && pressedBackdrop) close(); });
    dialog.addEventListener('close', function () { document.documentElement.classList.remove('waitlist-open'); });
    input.addEventListener('input', function () { if (error.textContent) fail(''); });
    form.addEventListener('submit', send);
  };

  var fail = function (message) {
    error.textContent = message;
    if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  };

  var setBusy = function (on) {
    busy = on;
    submit.setAttribute('aria-disabled', on ? 'true' : 'false');
    label.textContent = on ? 'Adding you…' : 'Join the waitlist';
  };

  var send = function (e) {
    e.preventDefault();
    if (busy) return;
    var email = input.value.trim();
    input.value = email;
    if (!email || !input.checkValidity()) { fail(MESSAGES.email); input.focus(); return; }
    fail('');
    setBusy(true);
    fetch('/api/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, website: form.elements.website.value })
    }).then(function (res) {
      return res.json().then(function (data) {
        if (res.ok && data.ok) return;
        throw new Error(data.error);
      });
    }).then(function () {
      doneText.textContent = 'We\'ll write to ' + email + ' when there\'s a place for you.';
      form.reset();
      form.hidden = true;
      done.hidden = false;
      dialog.setAttribute('aria-labelledby', 'waitlist-done-title');
      done.querySelector('h2').id = 'waitlist-done-title';
      done.focus();
    }).catch(function (err) {
      fail(MESSAGES.hasOwnProperty(err.message) ? MESSAGES[err.message] : MESSAGES.other);
      input.focus();
    }).then(function () { setBusy(false); });
  };

  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('[data-waitlist]');
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (!dialog) build();
    if (!busy) {
      fail('');
      form.hidden = false;
      done.hidden = true;
      dialog.setAttribute('aria-labelledby', 'waitlist-title');
    }
    document.documentElement.classList.add('waitlist-open');
    dialog.showModal();
    if (!form.hidden) input.focus();
  });
})();
