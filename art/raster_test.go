package art

import "testing"

const scene = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 30" width="48" height="30">
<rect x="0" y="0" width="48" height="30" fill="#29366f"/>
<rect x="0" y="20" width="48" height="10" fill="#38b764"/>
<circle cx="36" cy="10" r="5" fill="#ffcd75"/>
<rect x="6" y="12" width="8" height="8" fill="#b13e53"/>
</svg>`

func TestRasterizeSnapsShapesToThePalette(t *testing.T) {
	target, err := Rasterize(scene)
	if err != nil {
		t.Fatal(err)
	}
	if err := Check(target); err != nil {
		t.Fatal(err)
	}
	at := func(x, y int) byte { return target[y*Width+x] }
	if at(1, 1) != '8' || at(1, 25) != '6' || at(36, 10) != '4' || at(9, 15) != '2' {
		t.Fatalf("unexpected colours: sky %c grass %c sun %c house %c", at(1, 1), at(1, 25), at(36, 10), at(9, 15))
	}
}

func TestCheckRejectsFlatPictures(t *testing.T) {
	flat := make([]byte, Width*Height)
	for i := range flat {
		flat[i] = '8'
	}
	if Check(string(flat)) == nil {
		t.Fatal("a one-colour picture should be rejected")
	}
}
