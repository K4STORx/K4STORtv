const CONTACT_EMAIL = 'K4storTV@gmail.com';
const EMAIL_PATTERN = /^[\w%&+'-]+(\.[\w%&+'-]+)*@([a-z\d]+(-+[a-z\d]+)*\.)+[a-z]{2,}$/i;

const form = $('#contact-form');
const contactStatus = $('#contact .status');
const fields = [form.elements.name, form.elements.email, form.elements.message];
const required = {
  name: 'Please enter your name',
  email: 'Please enter your email',
  message: 'Please write a message'
};

function setContactStatus(text, isError = false) {
  contactStatus.textContent = text;
  contactStatus.classList.toggle('error', isError);
}

function validate(field) {
  const value = field.value.trim();
  let error = '';
  if (!value) error = required[field.name];
  else if (field.name === 'email' && !EMAIL_PATTERN.test(value)) error = 'Use an email like name@example.com';

  field.nextElementSibling.textContent = error;
  field.setAttribute('aria-invalid', !!error);
  return !error;
}

form.addEventListener('input', e => {
  if (e.target.getAttribute('aria-invalid') !== 'true') return;
  validate(e.target);
  if (!$('[aria-invalid="true"]', form)) setContactStatus('');
});

form.addEventListener('submit', async e => {
  e.preventDefault();

  const invalid = fields.filter(field => !validate(field));
  if (invalid.length) {
    setContactStatus(invalid.length === 1 ? 'Please fix the box marked in red' : 'Please fix the boxes marked in red', true);
    keepOnScreen(windows.contact);
    invalid[0].focus();
    return;
  }

  const [name, email, message] = fields.map(field => field.value.trim());
  const button = $('.btn', form);
  button.disabled = true;
  setContactStatus('Sending...');

  try {
    const res = await fetch(`https://formsubmit.co/ajax/${CONTACT_EMAIL}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        name,
        email,
        message,
        _replyto: email,
        _subject: `Website message from ${name}`,
        _template: 'table',
        _honey: form.elements._honey.value
      })
    });
    const data = await res.json();
    if (String(data.success) !== 'true') throw new Error(data.message);

    form.reset();
    setContactStatus('Message sent. Thank you!');
  } catch (err) {
    console.error(err);
    setContactStatus(`Could not send. Please email ${CONTACT_EMAIL}`, true);
  }

  button.disabled = false;
});

windows.contact.onopen = () => fields[0].focus();
