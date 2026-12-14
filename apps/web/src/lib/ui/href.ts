// #504 Link de botão e cartão: só http(s), âncora (#), caminho do próprio site (/) e mailto. O resto (javascript:, data:, //outro-site…) é recusado.
export const hrefSeguro = (h: string | null | undefined): string | undefined =>
  h != null && /^(https?:|mailto:|#|\/(?![/\\]))/i.test(h.trim()) ? h : undefined;
