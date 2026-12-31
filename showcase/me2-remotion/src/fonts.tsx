import React, { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";

let loaded = false;

export const fontCss = `
@font-face {
  font-family: 'Inter';
  src: url(${staticFile("fonts/Inter.woff2")}) format('woff2');
  font-weight: 100 900;
  font-style: normal;
  font-display: block;
}
@font-face {
  font-family: 'Outfit';
  src: url(${staticFile("fonts/Outfit.woff2")}) format('woff2');
  font-weight: 100 900;
  font-style: normal;
  font-display: block;
}
@font-face {
  font-family: 'Plus Jakarta Sans';
  src: url(${staticFile("fonts/PlusJakartaSans.woff2")}) format('woff2');
  font-weight: 200 800;
  font-style: normal;
  font-display: block;
}
`;

export const FontLoader: React.FC = () => {
  const [handle] = useState(() => (loaded ? null : delayRender("Loading fonts")));

  useEffect(() => {
    if (loaded || handle === null) return;
    const loads = [
      document.fonts.load('400 32px Inter'),
      document.fonts.load('600 32px Inter'),
      document.fonts.load('700 32px Inter'),
      document.fonts.load('800 32px Inter'),
      document.fonts.load('500 32px Outfit'),
      document.fonts.load('700 32px Outfit'),
      document.fonts.load('500 32px "Plus Jakarta Sans"'),
    ];
    Promise.all(loads)
      .then(() => document.fonts.ready)
      .then(() => {
        loaded = true;
        continueRender(handle);
      })
      .catch((err) => cancelRender(err));
  }, [handle]);

  return <style>{fontCss}</style>;
};
