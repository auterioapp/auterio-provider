import { SvgXml } from 'react-native-svg';
import ICONS from '../providerIcons.generated';

// PITWELL Provider icons (assets/icons/pitwell-provider-icons; the list is in
// assets/icons/README.md): one color, painted through currentColor. name is the
// file name without .svg. Bottom menu: tab-<name>-outline / tab-<name>-filled.
// strokeWidth (optional): one line weight for the whole drawing, to match icons from another set in a list.
export default function UiIcon({ name, size = 20, color = '#001941', style, strokeWidth }) {
  const drawn = ICONS[name];
  const xml = drawn && strokeWidth ? drawn.replace(/stroke-width="[\d.]+"/g, `stroke-width="${strokeWidth}"`) : drawn;
  if (!drawn) {
    if (__DEV__) console.warn(`UiIcon: no icon "${name}" in assets/icons/pitwell-provider-icons`);
    return null;
  }
  return <SvgXml xml={xml} width={size} height={size} color={color} style={style} />;
}

export const hasUiIcon = (name) => !!ICONS[name];
