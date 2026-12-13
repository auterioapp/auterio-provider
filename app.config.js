module.exports = {
  expo: {
    name: "PITWELL Provider",
    slug: "auterio-provider",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    ios: {
      bundleIdentifier: "app.auterio.pro",
      supportsTablet: true,
      config: {
        googleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_API_KEY,
      },
    },
    android: {
      package: "app.auterio.pro",
      config: {
        googleMaps: {
          apiKey: process.env.EXPO_PUBLIC_GOOGLE_API_KEY,
        },
      },
      adaptiveIcon: {
        backgroundColor: "#E6F4FE",
        foregroundImage: "./assets/android-icon-foreground.png",
        backgroundImage: "./assets/android-icon-background.png",
        monochromeImage: "./assets/android-icon-monochrome.png",
      },
    },
    web: {
      favicon: "./assets/favicon.png",
    },
    // EAS project @medinka/auterio-provider (push tokens); EAS_PROJECT_ID in .env overrides it.
    owner: "medinka",
    extra: { eas: { projectId: process.env.EAS_PROJECT_ID || "00dff672-87ec-49ca-9a54-bf3085cee52a" } },
    plugins: [
      "expo-notifications",
      "expo-status-bar",
      "expo-secure-store",
      "expo-font",
      // The invoice as a PDF (components/invoicePdf.js): its fonts and logo, and the share sheet.
      "expo-asset",
      "expo-sharing",
      [
        "expo-location",
        {
          // On the way, the position goes to the customer even while the provider
          // navigates in another app (backgroundLocation.js); it stops on arrival.
          locationWhenInUsePermission: "PITWELL uses your location to show jobs near you and the drive to the customer.",
          locationAlwaysAndWhenInUsePermission: "PITWELL shares your live position with the customer while you're on the way to them, also while you navigate in another app. Sharing stops when you arrive.",
          isIosBackgroundLocationEnabled: true,
          isAndroidBackgroundLocationEnabled: true,
          isAndroidForegroundServiceEnabled: true,
        },
      ],
      [
        "expo-image-picker",
        {
          cameraPermission: "PITWELL Provider uses your camera to take required job photos.",
          photosPermission: "PITWELL Provider accesses your photos to attach them to a job.",
        },
      ],
    ],
  },
};
