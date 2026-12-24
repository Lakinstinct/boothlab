// Theme: system, light or dark. The choice persists and follows the operating
// system while "system" is selected.

const ORDER = ['system', 'light', 'dark'];
const KEY = 'boothlab.theme';

export function createThemeController(onChange) {
  const media = window.matchMedia('(prefers-color-scheme: light)');
  let choice = localStorage.getItem(KEY) || 'system';

  const resolved = () => (choice === 'system' ? (media.matches ? 'light' : 'dark') : choice);

  function apply() {
    document.documentElement.dataset.theme = resolved();
    onChange?.({ choice, resolved: resolved() });
  }

  media.addEventListener('change', () => {
    if (choice === 'system') apply();
  });

  return {
    apply,
    get choice() {
      return choice;
    },
    get resolved() {
      return resolved();
    },
    cycle() {
      choice = ORDER[(ORDER.indexOf(choice) + 1) % ORDER.length];
      localStorage.setItem(KEY, choice);
      apply();
      return choice;
    }
  };
}
