import { spacing, tabBarClearance, Toast, type ToastProps } from "@app/ui";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AccessibilityInfo, Platform, StyleSheet, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

export type ToastOptions = ToastProps & { durationMs?: number };

type ToastApi = { show: (options: ToastOptions) => void };

const DEFAULT_DURATION_MS = 4000;

const ToastContext = createContext<ToastApi | null>(null);

// El aviso breve de toda la app: uno a la vez, y el nuevo sustituye al anterior. Se monta en la
// raíz para que sobreviva al cambio de pantalla («Guardado» justo antes de volver).
export function ToastProvider({ children }: { children: ReactNode }) {
  // Un objeto nuevo en cada `show`: así el plazo empieza otra vez aunque el texto se repita.
  const [current, setCurrent] = useState<ToastOptions | null>(null);
  // Fuera de las pestañas no hay quien diga el hueco: se cuenta con el área segura.
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;

  const show = useCallback((options: ToastOptions) => {
    setCurrent({ ...options });
    // `accessibilityLiveRegion` solo lo atiende Android: a VoiceOver se le dice aparte.
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(options.message);
  }, []);

  useEffect(() => {
    if (current === null) return;
    const timer = setTimeout(() => {
      setCurrent(null);
    }, current.durationMs ?? DEFAULT_DURATION_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [current]);

  const api = useMemo(() => ({ show }), [show]);
  const action = current?.action;

  return (
    <ToastContext.Provider value={api}>
      {children}
      {current === null ? null : (
        <View
          pointerEvents="box-none"
          style={[styles.host, { bottom: tabBarClearance(bottomInset) }]}
        >
          <Toast
            message={current.message}
            {...(action === undefined
              ? {}
              : {
                  action: {
                    label: action.label,
                    onPress: () => {
                      setCurrent(null);
                      action.onPress();
                    },
                  },
                })}
          />
        </View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (api === null) throw new Error("useToast necesita un ToastProvider");
  return api;
}

const styles = StyleSheet.create({
  host: { position: "absolute", left: spacing.lg, right: spacing.lg },
});
