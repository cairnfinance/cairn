const form = document.querySelector('[data-waitlist]');
const { email, pilot, beta, website } = form.elements;
const submit = form.querySelector('[type="submit"]');
const toggle = form.querySelector('[data-waitlist-remove]');
const message = form.querySelector('.wl-msg');
let removing = false;
let busy = false;

function say(text, error = false) {
  message.hidden = !text;
  message.classList.toggle('is-error', error);
  message.textContent = text;
  email.removeAttribute('aria-invalid');
  pilot.removeAttribute('aria-invalid');
}

function render() {
  for (const label of form.querySelectorAll('.check')) label.hidden = removing;
  for (const field of [email, pilot, beta, submit, toggle]) field.disabled = busy;
  submit.textContent = busy ? (removing ? 'Removing…' : 'Joining…') :
    (removing ? 'Remove my email' : 'Join the waitlist');
  toggle.textContent = removing ? 'Join instead' : 'Remove my email';
  form.setAttribute('aria-busy', String(busy));
}

toggle.addEventListener('click', () => {
  removing = !removing;
  say('');
  render();
  email.focus();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const address = email.value.trim();
  if (address.length > 254 || !/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(address)) {
    say('Enter a valid email address.', true);
    email.setAttribute('aria-invalid', 'true');
    return email.focus();
  }
  if (!removing && !pilot.checked) {
    say('Tick the first box to receive an invitation.', true);
    pilot.setAttribute('aria-invalid', 'true');
    return pilot.focus();
  }
  const payload = { email: address, website: website.value };
  if (!removing) Object.assign(payload, { pilotConsent: true, betaConsent: beta.checked });
  busy = true;
  render();
  say('');
  const unavailable = 'We could not confirm this change. Please try again.';
  try {
    const response = await fetch('/api/waitlist', {
      method: removing ? 'DELETE' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.ok !== true) {
      say(result?.error || unavailable, true);
      return;
    }
    say(removing ? 'Your email has been removed from this waitlist.' :
      'You’re on the list. We’ll email you when the next pilot opens.');
    form.reset();
    removing = false;
  } catch {
    say(unavailable, true);
  } finally {
    busy = false;
    render();
    if (document.activeElement === document.body) submit.focus();   // it lost the focus while it was switched off
  }
});

render();
form.hidden = false;
document.querySelector('[data-waitlist-help]').hidden = true;
