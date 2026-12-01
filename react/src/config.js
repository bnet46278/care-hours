// The online database, the same one the classic app uses (see config.js at the top of the repository).
// Both values are meant to be public: the access rules in setup.sql decide what each signed-in person can see.
// NEVER put the "service_role" or "secret" key here. Leave them empty and Care Hours works on each device only.
export default {
  supabaseUrl: "https://ygzaypnzkjrqdlcvghjm.supabase.co",
  supabaseAnonKey: "sb_publishable__0Fw5gI4KfGo6SEhmKEbRA_kyRkQG2k",
};
