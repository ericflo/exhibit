// Safari on a phone zooms in when somebody taps on a field whose text is smaller than 16 pixels, such as a program. This
// prevents it, and pages can still be zoomed by hand there. In other browsers they couldn't be any more, so it's only for
// Safari. A saved page contains the text of this function.
export const steady = () => {
  if (CSS.supports("-webkit-touch-callout", "none")) document.querySelector("meta[name=viewport]").content += ", maximum-scale=1";
};
