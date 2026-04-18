/**
 * api.js — Network / API layer
 * All external fetch calls live here. Nothing else in the app calls fetch().
 *
 * Strategy:
 *   1. TMDB direct lookup by tmdbId  — zero-ambiguity, guaranteed correct poster
 *   2. TMDB search by title + year   — fallback for movies without a tmdbId
 *   3. OMDb by title + year          — second fallback for wide coverage
 *   4. null                          — show emoji placeholder
 */

var API = (function () {

  // ── Config ────────────────────────────────────────────────────────────────
  var TMDB_IMG_BASE = "https://image.tmdb.org/t/p/w500";

  // TMDB v4 Bearer token — read-only access
  var TMDB_TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiI2YWU3MmVmMDVkZThlN2I4ZmNhNzIwNGM2OTE2Yzc2NCIsIm5iZiI6MTc3NTgxMDk4MS4zNTksInN1YiI6IjY5ZDhiOWE1YzgwY2IwNDdiYjEyMzZiMCIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ.9LJl1ir_aZKpL-8OYGhzTYv8M2E2YqjkRx2giSiI9Ro";
  var OMDB_KEY   = "trilogy";

  // ── Private helpers ───────────────────────────────────────────────────────

  function tmdbFetch(path) {
    var controller = new AbortController();
    var timeoutId = setTimeout(function () { controller.abort(); }, 2000);

    return fetch("https://api.themoviedb.org/3" + path, {
      headers: {
        "Authorization": "Bearer " + TMDB_TOKEN,
        "Content-Type":  "application/json",
      },
      signal: controller.signal
    })
    .then(function (r) {
      clearTimeout(timeoutId);
      if (r.status === 401) throw new Error("TMDB 401 — invalid token");
      if (r.status === 404) throw new Error("TMDB 404 — not found");
      if (!r.ok)            throw new Error("TMDB HTTP " + r.status);
      return r.json();
    })
    .catch(function(err) {
      clearTimeout(timeoutId);
      throw err;
    });
  }

  /**
   * Pick the best result from a TMDB search results array.
   * Prefers an exact title + year match; falls back to first result.
   */
  function bestTMDBResult(results, movie) {
    if (!results || !results.length) return null;

    var exact = results.find(function (r) {
      return (
        r.title.toLowerCase() === movie.name.toLowerCase() &&
        r.release_date &&
        r.release_date.startsWith(String(movie.year))
      );
    });

    return exact || results[0];
  }

  // ── Public API ────────────────────────────────────────────────────────────

  return {

    /**
     * Fetch a poster URL for a movie.
     * Tries TMDB direct → TMDB search → OMDb → null.
     * Returns a Promise<string|null>.
     */
    fetchPoster: function (movie) {
      // Layer 1: TMDB direct lookup (tmdbId guaranteed correct)
      if (movie.tmdbId) {
        return tmdbFetch("/movie/" + movie.tmdbId)
          .then(function (data) {
            if (data.poster_path) return TMDB_IMG_BASE + data.poster_path;
            // Movie exists on TMDB but has no poster — skip to OMDb
            return API._fetchPosterOMDb(movie);
          })
          .catch(function (err) {
            // 404 = wrong id, other = network issue — try search
            console.warn("[API] TMDB direct failed for", movie.name, "—", err.message);
            return API._fetchPosterTMDBSearch(movie);
          });
      }

      // No tmdbId — go straight to search
      return API._fetchPosterTMDBSearch(movie);
    },

    _fetchPosterTMDBSearch: function (movie) {
      var path = "/search/movie?query=" + encodeURIComponent(movie.name) +
                 "&year=" + movie.year + "&language=en-US&page=1";

      return tmdbFetch(path)
        .then(function (data) {
          var result = bestTMDBResult(data.results, movie);
          if (result && result.poster_path) return TMDB_IMG_BASE + result.poster_path;
          return API._fetchPosterOMDb(movie);
        })
        .catch(function () {
          return API._fetchPosterOMDb(movie);
        });
    },

    _fetchPosterOMDb: function (movie) {
      var url = "https://www.omdbapi.com/" +
                "?apikey=" + OMDB_KEY +
                "&t="      + encodeURIComponent(movie.name) +
                "&y="      + movie.year +
                "&type=movie";

      var controller = new AbortController();
      var timeoutId = setTimeout(function() { controller.abort(); }, 2000);

      return fetch(url, { signal: controller.signal })
        .then(function (r) {
          clearTimeout(timeoutId);
          if (!r.ok) throw new Error("OMDb HTTP " + r.status);
          return r.json();
        })
        .then(function (data) {
          if (data.Response === "True" && data.Poster && data.Poster !== "N/A") {
            return data.Poster;
          }
          return null;
        })
        .catch(function () {
          clearTimeout(timeoutId);
          return null;
        });
    },
  };

})();
