type AmapJsEnv = Record<string, string | undefined>;

export type AmapJsConfig = {
  key: string;
  securityJsCode: string;
};

export function getAmapJsConfig(env: AmapJsEnv): AmapJsConfig | null {
  const key = env.NEXT_PUBLIC_AMAP_JS_API_KEY?.trim();
  const securityJsCode = env.NEXT_PUBLIC_AMAP_SECURITY_JS_CODE?.trim();

  if (!key || !securityJsCode) {
    return null;
  }

  return {
    key,
    securityJsCode,
  };
}

export function getAmapJsConfigNotice(config: AmapJsConfig | null) {
  return config
    ? "已接入高德 JS API 地图底图与路线渲染。"
    : "未配置 NEXT_PUBLIC_AMAP_JS_API_KEY / NEXT_PUBLIC_AMAP_SECURITY_JS_CODE，当前使用本地路线示意图。";
}
