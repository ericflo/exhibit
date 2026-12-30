// Something that happens elsewhere on the page than where the focus is, such as an error below the code, has to be told to
// a screen reader. It says the text when it is done with what it is saying.
let box;
export function announce(text = "") {
  if (!box?.isConnected) {
    box = document.createElement("div");
    box.setAttribute("role", "status");
    box.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap";
    document.body.append(box);
  }
  if (box.textContent !== text) box.textContent = text;
}
