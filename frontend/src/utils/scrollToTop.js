export const scrollPageToTop = (behavior = 'smooth') => {
  if (typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior });
  }
  if (typeof document !== 'undefined') {
    const main = document.getElementById('main-content');
    if (main && typeof main.scrollTo === 'function') {
      main.scrollTo({ top: 0, behavior });
    }
  }
};
