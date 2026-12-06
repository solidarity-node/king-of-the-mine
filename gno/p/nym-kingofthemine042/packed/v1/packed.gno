// Package packed is a sorted map of short strings that keeps many entries in
// one page. On chain, every object costs a few hundred bytes of storage
// deposit besides its content: an entry of a B+ tree of gno.land/p/nt/bptree
// is an object of its own and costs ~400 to ~2,500 bytes, where an entry of a
// page costs little more than its key and value.
//
// A page holds the keys and the values of its entries in one sorted list,
// read by binary search. The pages live in a B+ tree, each under its lowest bound: the first
// page under "", every other one under the key of its first entry when it
// was made. A page splits in two past maxPageEntries, and goes away once
// empty, except the first. Keys must not be empty.
package packed

import (
	"gno.land/p/nt/bptree/v0"
)

// maxPageEntries is the size past which a page splits in two. Larger pages
// cost less storage per entry, and more gas to write.
const maxPageEntries = 32

// Map is a sorted map from string keys to string values. The zero value is
// an empty map, ready to use.
//
// A page is one list of strings, the keys and the values in turn, sorted by
// key: one object to read and write, besides the entry of the B+ tree.
type Map struct {
	pages bptree.BPTree // the lowest bound of each page → the page, a []string
	size  int
}

// Size is the number of entries.
func (m *Map) Size() int { return m.size }

// Get returns the value of key.
func (m *Map) Get(key string) (string, bool) {
	if key == "" {
		return "", false
	}
	_, pg, ok := m.pageOf(key)
	if !ok {
		return "", false
	}
	i, found := search(pg, key)
	if !found {
		return "", false
	}
	return pg[2*i+1], true
}

// Has reports whether key has a value.
func (m *Map) Has(key string) bool {
	_, ok := m.Get(key)
	return ok
}

// Set gives key the value; it returns true when key had one before.
func (m *Map) Set(key, value string) (updated bool) {
	if key == "" {
		panic("packed: empty key")
	}
	bound, pg, ok := m.pageOf(key)
	if !ok {
		bound, pg = "", nil
	}
	i, found := search(pg, key)
	if found {
		if pg[2*i+1] != value {
			pg[2*i+1] = value
		}
		return true
	}
	// A new list of the exact size: a spare capacity would be stored too.
	next := make([]string, len(pg)+2)
	copy(next, pg[:2*i])
	next[2*i], next[2*i+1] = key, value
	copy(next[2*i+2:], pg[2*i:])
	m.size++
	if len(next) <= 2*maxPageEntries {
		m.pages.Set(bound, next)
		return false
	}
	// The right half moves to a page of its own, under its first key.
	half := len(next) / 4 * 2
	left := make([]string, half)
	copy(left, next[:half])
	right := make([]string, len(next)-half)
	copy(right, next[half:])
	m.pages.Set(bound, left)
	m.pages.Set(right[0], right)
	return false
}

// Remove deletes key; it returns its value, and whether it had one.
func (m *Map) Remove(key string) (string, bool) {
	if key == "" {
		return "", false
	}
	bound, pg, ok := m.pageOf(key)
	if !ok {
		return "", false
	}
	i, found := search(pg, key)
	if !found {
		return "", false
	}
	value := pg[2*i+1]
	m.size--
	if len(pg) == 2 && bound != "" {
		m.pages.Remove(bound)
		return value, true
	}
	next := make([]string, len(pg)-2)
	copy(next, pg[:2*i])
	copy(next[2*i:], pg[2*i+2:])
	m.pages.Set(bound, next)
	return value, true
}

// Iterate calls cb with each entry in key order, until cb returns true.
func (m *Map) Iterate(cb func(key, value string) bool) {
	m.IterateByOffset(0, m.size, cb)
}

// IterateByOffset calls cb with count entries at most in key order, from the
// one at position offset (0 for the first), until cb returns true.
func (m *Map) IterateByOffset(offset, count int, cb func(key, value string) bool) {
	if offset < 0 {
		offset = 0
	}
	m.pages.Iterate("", "", func(_ string, v any) bool {
		if count <= 0 {
			return true
		}
		pg := v.([]string)
		n := len(pg) / 2
		if offset >= n {
			offset -= n
			return false
		}
		for i := offset; i < n; i++ {
			count--
			if cb(pg[2*i], pg[2*i+1]) || count <= 0 {
				count = 0
				return true
			}
		}
		offset = 0
		return false
	})
}

// ReverseIterateByOffset calls cb with count entries at most in reverse key
// order, from the one at position offset from the end (0 for the last),
// until cb returns true.
func (m *Map) ReverseIterateByOffset(offset, count int, cb func(key, value string) bool) {
	if offset < 0 {
		offset = 0
	}
	m.pages.ReverseIterate("", "", func(_ string, v any) bool {
		if count <= 0 {
			return true
		}
		pg := v.([]string)
		n := len(pg) / 2
		if offset >= n {
			offset -= n
			return false
		}
		for i := n - 1 - offset; i >= 0; i-- {
			count--
			if cb(pg[2*i], pg[2*i+1]) || count <= 0 {
				count = 0
				return true
			}
		}
		offset = 0
		return false
	})
}

// IndexOf is the position of key in key order (0 for the first), and
// whether key has a value. It reads every page before the one of key.
func (m *Map) IndexOf(key string) (int, bool) {
	if key == "" {
		return 0, false
	}
	bound, pg, ok := m.pageOf(key)
	if !ok {
		return 0, false
	}
	i, found := search(pg, key)
	if !found {
		return 0, false
	}
	before := 0
	m.pages.Iterate("", bound, func(k string, v any) bool {
		if k == bound {
			return true
		}
		before += len(v.([]string)) / 2
		return false
	})
	return before + i, true
}

// pageOf finds the page that holds key, or would hold it.
func (m *Map) pageOf(key string) (bound string, pg []string, ok bool) {
	m.pages.ReverseIterate("", key, func(k string, v any) bool {
		bound, pg, ok = k, v.([]string), true
		return true
	})
	return
}

// search is the position of key among the entries of page pg, or where it
// goes, and whether it is there.
func search(pg []string, key string) (int, bool) {
	lo, hi := 0, len(pg)/2
	for lo < hi {
		mid := (lo + hi) / 2
		if pg[2*mid] < key {
			lo = mid + 1
		} else {
			hi = mid
		}
	}
	return lo, 2*lo < len(pg) && pg[2*lo] == key
}
