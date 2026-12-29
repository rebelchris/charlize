for (const b of document.querySelectorAll('.switches button')) {
  b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', on);
    document.getElementById(b.getAttribute('aria-controls')).hidden = !on;
  });
}
