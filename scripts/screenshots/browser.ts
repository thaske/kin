/** Just enough of the Chrome DevTools protocol to click around and capture. */
export async function openPage(chromePort: number, theme: string) {
  const target = (await (
    await fetch(`http://127.0.0.1:${chromePort}/json/new?about:blank`, {
      method: "PUT",
    })
  ).json()) as { webSocketDebuggerUrl: string };
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => {
    socket.onopen = resolve;
  });

  interface Reply {
    id: number;
    error?: { message: string };
    result: {
      data: string;
      result: { value: unknown };
      exceptionDetails?: { exception?: { description?: string } };
    };
  }
  let lastId = 0;
  const waiting = new Map<number, (reply: Reply) => void>();
  socket.onmessage = ({ data }) => {
    const reply = JSON.parse(String(data)) as Reply;
    waiting.get(reply.id)?.(reply);
    waiting.delete(reply.id);
  };
  async function command(method: string, params = {}) {
    const id = ++lastId;
    const reply = await new Promise<Reply>((resolve) => {
      waiting.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
    if (reply.error) throw new Error(`${method}: ${reply.error.message}`);
    return reply.result;
  }
  async function run(expression: string) {
    const { result, exceptionDetails } = await command("Runtime.evaluate", {
      expression,
      returnByValue: true,
    });
    if (exceptionDetails)
      throw new Error(exceptionDetails.exception?.description);
    return result.value;
  }

  await command("Page.enable");
  await command("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value: theme }],
  });

  return {
    /** Loads a page at the given size, at 2x so the image stays sharp. */
    async go(url: string, width: number, height: number) {
      await command("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 2,
        mobile: width < 768,
      });
      await command("Page.navigate", { url });
      await Bun.sleep(2500);
    },
    /** Clicks the first button whose label or text starts with `name`. */
    async click(name: string) {
      await run(`(() => {
        const name = ${JSON.stringify(name)};
        const scope = document.querySelector("dialog[open]") ?? document;
        const button = [...scope.querySelectorAll("button")].find((b) =>
          (b.getAttribute("aria-label") ?? b.textContent).trim().startsWith(name));
        if (!button) throw new Error("No button named " + name);
        button.click();
      })()`);
      await Bun.sleep(1000);
    },
    async capture(path: string) {
      const { data } = await command("Page.captureScreenshot");
      await Bun.write(path, Buffer.from(data, "base64"));
    },
  };
}
