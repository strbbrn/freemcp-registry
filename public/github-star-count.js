const starElements = document.querySelectorAll('[data-repository-stars]');
if (starElements.length) {
  fetch('/api/github-stars')
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (!Number.isSafeInteger(data?.stars) || data.stars < 0) return;
      const count = data.stars.toLocaleString();
      const label = count + (data.stars === 1 ? ' star' : ' stars');
      for (const element of starElements) {
        element.textContent = count;
        element.closest('a').setAttribute('aria-label', 'Star on GitHub, ' + label);
        element.hidden = false;
      }
    })
    .catch(() => {});
}
