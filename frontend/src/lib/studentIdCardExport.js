import { cardLayout } from "./studentIdCardLayout";

function imageData(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () =>
      reject(new Error("The card image could not be read."));
    reader.readAsDataURL(blob);
  });
}

export async function studentCardPng(svg) {
  const copy = svg.cloneNode(true);
  await Promise.all(
    [...copy.querySelectorAll("image[href]")].map(async (image) => {
      const response = await fetch(image.getAttribute("href"), {
        credentials: "include",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok)
        throw new Error("Could not load the card artwork. Try again.");
      image.setAttribute("href", await imageData(await response.blob()));
    }),
  );
  copy.setAttribute("width", String(cardLayout.width));
  copy.setAttribute("height", String(cardLayout.height));
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(copy)], {
      type: "image/svg+xml;charset=utf-8",
    }),
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = cardLayout.width * 2;
    canvas.height = cardLayout.height * 2;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("PNG export is unavailable in this browser.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(new Error("The PNG could not be created.")),
        "image/png",
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
