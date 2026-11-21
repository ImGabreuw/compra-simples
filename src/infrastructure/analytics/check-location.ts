import type { CheckLocation } from "../../application/shopping-events.ts"

export function locateCheckedItem(): Promise<CheckLocation> {
  return new Promise(resolve => {
    if (!navigator.geolocation) {
      resolve({ result: "unsupported" })
      return
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({
        result: "available",
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
      }),
      error => {
        const result = error.code === 1 ? "denied" : error.code === 3 ? "timeout" : "unavailable"
        resolve({ result })
      },
      { enableHighAccuracy: false, maximumAge: 0, timeout: 8_000 },
    )
  })
}
