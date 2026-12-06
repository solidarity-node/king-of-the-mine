package packed

import (
	"strconv"
	"strings"
	"testing"
)

// model is the reference: a sorted slice of entries.
type entry struct{ key, value string }

type model struct{ entries []entry }

func (md *model) index(key string) (int, bool) {
	for i, e := range md.entries {
		if e.key == key {
			return i, true
		}
		if e.key > key {
			return i, false
		}
	}
	return len(md.entries), false
}

func (md *model) set(key, value string) bool {
	i, found := md.index(key)
	if found {
		md.entries[i].value = value
		return true
	}
	md.entries = append(md.entries, entry{})
	copy(md.entries[i+1:], md.entries[i:])
	md.entries[i] = entry{key, value}
	return false
}

func (md *model) remove(key string) (string, bool) {
	i, found := md.index(key)
	if !found {
		return "", false
	}
	v := md.entries[i].value
	md.entries = append(md.entries[:i], md.entries[i+1:]...)
	return v, true
}

// rng is a small deterministic generator, so that a failure replays.
type rng struct{ state uint64 }

func (r *rng) next(n int) int {
	r.state = r.state*6364136223846793005 + 1442695040888963407
	return int((r.state >> 33) % uint64(n))
}

func keyOf(r *rng) string {
	// Keys of different lengths and shared prefixes, as addresses and ids are.
	return "k" + strconv.Itoa(r.next(400)) + strings.Repeat("x", r.next(3))
}

func valueOf(r *rng) string {
	return strings.Repeat("v", r.next(120)) + strconv.Itoa(r.next(1000))
}

func checkSame(t *testing.T, m *Map, md *model) {
	t.Helper()
	if m.Size() != len(md.entries) {
		t.Fatalf("size %d, want %d", m.Size(), len(md.entries))
	}
	i := 0
	m.Iterate(func(k, v string) bool {
		if i >= len(md.entries) || md.entries[i].key != k || md.entries[i].value != v {
			t.Fatalf("entry %d is %q=%q, want %v", i, k, v, md.entries[i])
		}
		i++
		return false
	})
	if i != len(md.entries) {
		t.Fatalf("iterated %d entries, want %d", i, len(md.entries))
	}
	for j, e := range md.entries {
		v, ok := m.Get(e.key)
		if !ok || v != e.value {
			t.Fatalf("Get(%q) = %q, %v; want %q", e.key, v, ok, e.value)
		}
		if idx, ok := m.IndexOf(e.key); !ok || idx != j {
			t.Fatalf("IndexOf(%q) = %d, %v; want %d", e.key, idx, ok, j)
		}
	}
}

func TestMatchesModel(t *testing.T) {
	var m Map
	md := &model{}
	r := &rng{state: 42}
	for step := 0; step < 2000; step++ {
		key := keyOf(r)
		if r.next(4) == 0 {
			gotV, gotOK := m.Remove(key)
			wantV, wantOK := md.remove(key)
			if gotV != wantV || gotOK != wantOK {
				t.Fatalf("step %d: Remove(%q) = %q, %v; want %q, %v", step, key, gotV, gotOK, wantV, wantOK)
			}
		} else {
			value := valueOf(r)
			if got, want := m.Set(key, value), md.set(key, value); got != want {
				t.Fatalf("step %d: Set(%q) updated = %v, want %v", step, key, got, want)
			}
		}
		if step%500 == 0 {
			checkSame(t, &m, md)
		}
	}
	checkSame(t, &m, md)
	if m.pages.Size() < 3 {
		t.Fatalf("the map should have split into several pages, has %d", m.pages.Size())
	}
}

func TestOffsets(t *testing.T) {
	var m Map
	md := &model{}
	r := &rng{state: 7}
	for i := 0; i < 600; i++ {
		key := keyOf(r)
		value := valueOf(r)
		m.Set(key, value)
		md.set(key, value)
	}
	n := len(md.entries)
	for _, c := range [][2]int{{0, 5}, {3, 10}, {n - 4, 10}, {n, 3}, {37, 200}, {0, n}} {
		offset, count := c[0], c[1]
		var got []string
		m.IterateByOffset(offset, count, func(k, _ string) bool {
			got = append(got, k)
			return false
		})
		var want []string
		for i := offset; i < n && i < offset+count; i++ {
			want = append(want, md.entries[i].key)
		}
		if strings.Join(got, ",") != strings.Join(want, ",") {
			t.Fatalf("IterateByOffset(%d, %d) = %v, want %v", offset, count, got, want)
		}
		got = nil
		m.ReverseIterateByOffset(offset, count, func(k, _ string) bool {
			got = append(got, k)
			return false
		})
		want = nil
		for i := n - 1 - offset; i >= 0 && i > n-1-offset-count; i-- {
			want = append(want, md.entries[i].key)
		}
		if strings.Join(got, ",") != strings.Join(want, ",") {
			t.Fatalf("ReverseIterateByOffset(%d, %d) = %v, want %v", offset, count, got, want)
		}
	}
	// A callback that returns true stops the walk.
	seen := 0
	m.Iterate(func(_, _ string) bool {
		seen++
		return seen == 3
	})
	if seen != 3 {
		t.Fatalf("the walk went on after the callback stopped it: %d", seen)
	}
}

func TestEmptyAndMissing(t *testing.T) {
	var m Map
	if _, ok := m.Get("a"); ok {
		t.Fatal("an empty map has no entry")
	}
	if _, ok := m.Remove("a"); ok {
		t.Fatal("an empty map removes nothing")
	}
	if _, ok := m.IndexOf("a"); ok {
		t.Fatal("an empty map has no position")
	}
	m.Set("b", "")
	if v, ok := m.Get("b"); !ok || v != "" {
		t.Fatal("an empty value is a value")
	}
	if _, ok := m.Get(""); ok {
		t.Fatal("the empty key is never set")
	}
	m.Remove("b")
	if m.Size() != 0 || m.Has("b") {
		t.Fatal("the map should be empty again")
	}
	m.Set("c", "1")
	if v, _ := m.Get("c"); v != "1" {
		t.Fatal("the first page works again once emptied")
	}
}

func TestRefusesTheEmptyKey(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("Set with an empty key should panic")
		}
	}()
	var m Map
	m.Set("", "v")
}

func TestAnyCharacter(t *testing.T) {
	var m Map
	m.Set("a\tb\nc|d", "x\ny\tz")
	if v, ok := m.Get("a\tb\nc|d"); !ok || v != "x\ny\tz" {
		t.Fatal("keys and values may hold any character")
	}
}
