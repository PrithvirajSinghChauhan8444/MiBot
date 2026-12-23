package web

import "net/http"

func (a *WebAdapter) handleAuthSession(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost && r.Method != http.MethodDelete {
		w.Header().Set("Allow", "POST, DELETE")
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	cookie := &http.Cookie{
		Name:     sessionCookieName,
		Value:    a.security.AuthToken,
		Path:     "/",
		HttpOnly: true,
		Secure:   r.TLS != nil,
		SameSite: http.SameSiteLaxMode,
	}
	if r.Method == http.MethodDelete || cookie.Value == "" {
		cookie.Value = ""
		cookie.MaxAge = -1
	}
	http.SetCookie(w, cookie)
	w.WriteHeader(http.StatusNoContent)
}
