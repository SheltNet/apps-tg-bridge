export type AppButtonStyle = 'filled' | 'tonal' | 'outlined' | 'elevated';

export interface AppButton {
    label?: Record<string, string>;
    url?: string;
    style?: AppButtonStyle;
    deepLink?: boolean;
    icon?: string;
}

export interface Step {
    title?: Record<string, string>;
    description?: Record<string, string>;
    buttons?: AppButton[];
}

export interface PlatformApp {
    id: string;
    name: string;
    isFeatured?: boolean;
    urlScheme?: string;
    isNeedBase64Encoding?: boolean;
    installationStep?: Step;
    additionalBeforeAddSubscriptionStep?: Step;
    addSubscriptionStep?: Step;
    additionalAfterAddSubscriptionStep?: Step;
    connectAndUseStep?: Step;
}

export interface Platform {
    name: string;
    icon: string;
    apps: PlatformApp[];
}

export interface Branding {
    name?: string;
    logo?: string;
    supportUrl?: string;
}

export interface AppState {
    branding: Branding;
    platforms: Record<string, Platform>;
    platformKeys: string[];
    currentPlatform: string | null;
    subscriptionUrl?: string;
    loading: boolean;
    locale: string;
    translations: Record<string, string>;
    supportedLocales: string[];
    defaultLocale: string;
}

export enum UserStatus {
    NOT_REGISTERED = "NOT_REGISTERED",
    ACTIVE = "ACTIVE",
    EXPIRED = "EXPIRED",
    DISABLED = "DISABLED",
    EXHAUSTED = "EXHAUSTED"
}

export interface UserDto {
    id: string;
    telegramId: number;
    title?: string;
    status: UserStatus;
    expiredAt?: number;
    totalTraffic?: number;
    download: number;
    upload: number;
}

export interface UserInfo {
    user?: UserDto;
    sub?: string;
}

export interface ApiResponse<T> {
    response?: T;
    error?: any;
    success: boolean;
}