import { useEffect } from 'react';

import { applyBrandingTheme } from './apply-branding';
import { usePublicBranding } from './queries';

export function CompanyBrandingEffect() {
  const { data } = usePublicBranding();
  const primaryColor = data?.primaryColor ?? null;
  const secondaryColor = data?.secondaryColor ?? null;
  const backgroundColor = data?.backgroundColor ?? null;

  useEffect(() => {
    return applyBrandingTheme({ primaryColor, secondaryColor, backgroundColor });
  }, [primaryColor, secondaryColor, backgroundColor]);

  return null;
}
