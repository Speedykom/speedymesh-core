import type { FeatureModule } from '@/common/utils/modules';

// The home dashboard's Data Catalog carousel reads the data product catalog,
// so it follows the data-products module alone. It has nothing to do with
// DataHub, whose flag used to hide it.
export const homeCatalogCarouselEnabled = (
  moduleEnabled: (module: FeatureModule) => boolean
): boolean => moduleEnabled('data-products');
