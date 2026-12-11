import { useMutation, useQuery } from "@tanstack/react-query";

import {
  getCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  type LoginRequest,
  type RegisterRequest,
} from "../api/auth.api";

export const authKeys = {
  currentUser: ["auth", "current-user"] as const,
};

export function useCurrentUser(enabled = true) {
  return useQuery({
    queryKey: authKeys.currentUser,
    queryFn: getCurrentUser,
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}

export function useLogin() {
  return useMutation({
    mutationFn: (data: LoginRequest) => loginUser(data),
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (data: RegisterRequest) => registerUser(data),
  });
}

export function useLogout() {
  return useMutation({
    mutationFn: logoutUser,
  });
}
