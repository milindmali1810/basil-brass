// The landing page's one task: send the workbook to POST /api/events (the same endpoint the API documents),
// then open the event page, or list every problem in plain words. system.js checks the field first
// (an empty file field shows its own error under the field); this runs only for a valid form.
const form = document.getElementById('upload-form');
const status = form?.querySelector('[data-form-status]');
const box = document.getElementById('upload-errors');
const button = form?.querySelector('[type="submit"]');

const say = (text) => { if (status) status.textContent = text || ''; };

function hostNote(n) {
  if (!n) return '';
  if (!n.to)
    return /event_id/i.test(n.reason || '')
      ? "The file has no usable event ID, so the host couldn't be emailed."
      : 'The file has no usable host email, so this page is the only place the problem is shown.';
  switch (n.status) {
    case 'SENT': return `We've also emailed this list to the host (${n.to}).`;
    case 'SKIPPED_RESERVED': return `The host address (${n.to}) is a test address, so no email was sent to the host.`;
    case 'SKIPPED_NOT_ALLOWED': return `The host address (${n.to}) isn't on the allowed list, so no email was sent to the host.`;
    case 'SKIPPED_CAP': return "Today's email limit has been reached, so the host wasn't emailed.";
    case 'FAILED': return `Emailing the host (${n.to}) failed. Please share this list with them.`;
    default: return "Email is switched off, so the host wasn't emailed.";
  }
}

function showProblems(message, details, note) {
  box.replaceChildren();
  const head = document.createElement('p');
  head.className = 'upload__title';
  head.textContent = message;
  box.append(head);
  if (details.length) {
    const ul = document.createElement('ul');
    for (const d of details) {
      const li = document.createElement('li');
      li.textContent = d.message;
      ul.append(li);
    }
    box.append(ul);
  }
  const extra = hostNote(note);
  if (extra) {
    const p = document.createElement('p');
    p.textContent = extra;
    box.append(p);
  }
  box.hidden = false;
}

form?.addEventListener('submit', async (e) => {
  if (!form.checkValidity()) return; // system.js marks the field and says what to fix
  e.preventDefault();
  const noFile = !form.elements.file?.files?.length;
  box.hidden = true;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  const wait = setTimeout(() => say('Checking your file'), 300);
  try {
    const res = await fetch('/api/events', { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
    const data = await res.json().catch(() => null);
    clearTimeout(wait);
    if (res.ok && data?.ok) {
      say('The file passed the check. Opening the event.');
      location.href = `/events/${data.id}`;
      return;
    }
    say('');
    if (noFile || data?.error?.code === 'NO_FILE') {
      showProblems('Choose the guest list file first: an .xlsx with a Guests sheet and an Event sheet.', [], null);
      return;
    }
    showProblems(data?.error?.message ?? `The upload failed (HTTP ${res.status}).`, data?.error?.details ?? [], data?.error?.hostNotification);
    box.focus?.();
  } catch {
    clearTimeout(wait);
    say('Not sent: the connection failed. Choose the file again and retry.');
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
});
