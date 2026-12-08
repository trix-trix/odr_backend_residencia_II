import { useEffect } from 'react';

import { useTheme } from '@/components/theme/theme-context';

import { applyBrandingTheme } from './apply-branding';
import { usePublicBranding } from './queries';

export function CompanyBrandingEffect() {
  const { data } = usePublicBranding();
  const { resolvedTheme } = useTheme();
  const primaryColor = data?.primaryColor ?? null;
  const secondaryColor = data?.secondaryColor ?? null;
  const backgroundColor = data?.backgroundColor ?? null;

  useEffect(() => {
    return applyBrandingTheme(
      { primaryColor, secondaryColor, backgroundColor },
      document.documentElement,
      { mode: resolvedTheme },
    );
  }, [primaryColor, secondaryColor, backgroundColor, resolvedTheme]);

  return null;
}
