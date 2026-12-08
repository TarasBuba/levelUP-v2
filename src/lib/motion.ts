const root = document.documentElement;
root.classList.add('motion-ready');

const revealGroups = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal-group]'));
revealGroups.forEach((group) => {
  const items = Array.from(group.querySelectorAll<HTMLElement>('[data-reveal]'));
  items.forEach((item, index) => {
    item.style.setProperty('--reveal-delay', `${Math.min(index, 6) * 70}ms`);
  });
});

const revealTargets = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
if (revealTargets.length > 0 && 'IntersectionObserver' in window) {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: '0px 0px -24px 0px' },
  );
  revealTargets.forEach((el) => revealObserver.observe(el));
} else {
  revealTargets.forEach((el) => el.classList.add('is-revealed'));
}

const spotlightTargets = Array.from(document.querySelectorAll<HTMLElement>('[data-partner-spotlight]'));
if (spotlightTargets.length > 0 && 'IntersectionObserver' in window) {
  const spotlightObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        entry.target.setAttribute('data-spotlight-active', entry.isIntersecting ? 'true' : 'false');
      });
    },
    { threshold: 0.15 },
  );
  spotlightTargets.forEach((el) => spotlightObserver.observe(el));
}
