/**
 * Idioma da interface (português ou inglês).
 *
 * Cada texto visível é escrito no código com as duas versões lado a lado:
 * tr('Criar', 'Create'). O idioma escolhido fica guardado no dispositivo e,
 * ao mudar, a app recarrega (assim os textos calculados ao carregar, como o
 * catálogo de blocos, ficam também no idioma certo). O motor corre num Web
 * Worker, que recebe o idioma em cada pedido (setLang).
 */
export type Lang = 'pt' | 'en';

const KEY = 'des-simulator:lang';

function readStored(): Lang {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'en' ? 'en' : 'pt';
  } catch {
    return 'pt';
  }
}

let current: Lang = readStored();

export function getLang(): Lang {
  return current;
}

/** Muda o idioma em memória (usado pelos workers e pelos testes). */
export function setLang(lang: Lang) {
  current = lang;
}

/** Guarda a escolha do utilizador e recarrega a app no novo idioma. */
export function chooseLang(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* sem armazenamento: fica só nesta sessão */
  }
  current = lang;
  document.documentElement.lang = lang === 'en' ? 'en' : 'pt-PT';
  window.location.reload();
}

/** Texto no idioma atual. */
export function tr<T = string>(pt: T, en: T): T {
  return current === 'en' ? en : pt;
}

/** Indica se a interface está em inglês. */
export function isEn(): boolean {
  return current === 'en';
}

/** Locale para formatar números e datas. */
export function locale(): string {
  return current === 'en' ? 'en-GB' : 'pt-PT';
}
