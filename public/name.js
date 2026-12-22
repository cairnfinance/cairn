// Asks which name to sign cards with and writes it on Stellar. Resolves to the name, or to null when somebody closes the dialog.
import { openWallet } from '/book.js';
import { esc } from '/card.js';
import { inWords, sheet } from '/frame.js';

// What is wrong with a name, or '' when it is fine. An address as a name would only confuse people.
export function nameProblem(name) {
  if (!name) return 'Type a name first.';
  if (new TextEncoder().encode(name).length > 32) return 'That name is too long. Use up to 32 letters, or fewer when they have accents.';
  return /^[GCM][A-Z2-7]{55}$/.test(name) ? 'That is an address. Pick a name instead.' : '';
}

export async function nameSheet() {
  const wallet = await openWallet(), { name: old } = await wallet.me();
  return new Promise(done => {
    let saved = null;
    const dialog = sheet(`<h2>Sign your cards</h2>
      <form novalidate style="display:grid;gap:1rem;margin-top:1rem;justify-items:start">
        <label class="field" style="width:100%">Your name<input name="name" autocomplete="nickname" value="${esc(old)}"><span class="hint">Everybody sees it on the cards you make, like “by Asha”. You can change it later. Names are not checked, so two people can have the same one.</span></label>
        <p class="bad" role="alert"></p><button class="pebble">Save the name</button>
      </form>`);
    const form = dialog.querySelector('form'), { name: input } = form.elements, bad = form.querySelector('.bad'), button = form.querySelector('.pebble');
    input.focus();
    dialog.addEventListener('close', () => done(saved));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if ('busy' in dialog.dataset) return;
      const name = input.value.trim().replace(/\s+/g, ' ');
      bad.textContent = nameProblem(name);
      input.setAttribute('aria-invalid', Boolean(bad.textContent));
      if (bad.textContent) return input.focus();
      if (name === old) { saved = name; return dialog.close(); }
      dialog.dataset.busy = ''; button.disabled = true; button.classList.add('busy'); button.textContent = 'Saving the name';
      try {
        await wallet.signAs(name);
        saved = name; dialog.close();
        dispatchEvent(new CustomEvent('cairn:changed', { detail: { what: 'named' } }));
      } catch (error) {
        bad.textContent = inWords(error);
        delete dialog.dataset.busy; button.disabled = false; button.classList.remove('busy'); button.textContent = 'Save the name';
      }
    });
  });
}
