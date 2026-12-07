import { requireOptionalNativeModule } from 'expo-modules-core';

const api = requireOptionalNativeModule('BandBridge');
export default api?.isSupported === false ? null : api;
