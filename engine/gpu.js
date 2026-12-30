// Hangi GPU'nun kullanıldığını raporlamak için WebGPU adaptör bilgisini okur.
export async function adapterInfo(powerPreference) {
  if (!self.navigator?.gpu) return { available: false };
  try {
    const adapter = await navigator.gpu.requestAdapter(powerPreference ? { powerPreference } : undefined);
    if (!adapter) return { available: false };
    const i = adapter.info || {};
    return {
      available: true,
      vendor: i.vendor,
      architecture: i.architecture,
      device: i.device,
      description: i.description,
      shaderF16: adapter.features.has('shader-f16'),
      maxBufferSize: adapter.limits.maxBufferSize,
    };
  } catch (e) {
    return { available: false, error: String(e) };
  }
}
