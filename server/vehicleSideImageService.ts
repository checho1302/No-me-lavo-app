export {
  isSafeVehicleImageProviderUrl as isSafeStudioProviderUrl,
  normalizeVehicleImageInput as normalizeSideImageResolveInput,
  VehicleImageService,
  vehicleImageService,
  type VehicleImageResolution as VehicleSideImageResolveResult,
  type VehicleImageResolveInput as VehicleSideImageResolveInput,
} from './vehicleImageService.ts';

import {
  vehicleImageService,
  type VehicleImageResolution,
  type VehicleImageResolveInput,
  type VehicleImageServiceOptions,
} from './vehicleImageService.ts';

export function clearVehicleSideImageServerCache(): void {
  vehicleImageService.clearCache();
}

export async function resolveVehicleSideImageOnServer(
  input: VehicleImageResolveInput,
  options?: VehicleImageServiceOptions
): Promise<VehicleImageResolution> {
  return vehicleImageService.resolveVehicleImage(input, options);
}
