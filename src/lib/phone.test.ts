import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PHONE_COUNTRIES,
  callingCode,
  countrySearchScore,
  cleanPhoneCountry,
  eraseAcross,
  formatPhone,
  phoneProblem,
  guessPhoneCountry,
  phoneExample,
  phoneField,
  phoneRowInput,
  switchPhoneCountry,
  typePhone,
} from "./phone.ts";
import { UNSERVED_COUNTRIES } from "./geo.ts";

const show = (value: string, country?: Parameters<typeof formatPhone>[1]) =>
  formatPhone(value, country).display;

describe("North American numbers", () => {
  it("show the US way, (567) 345-6789, however they were typed", () => {
    for (const typed of [
      "5673456789",
      "567 345 6789",
      "567-345-6789",
      "567.345.6789",
      "(567) 345-6789",
      "(567)-345-6789",
      " (567)345 6789 ",
    ]) {
      assert.equal(show(typed), "(567) 345-6789", typed);
    }
  });

  it("keep the +1 when it's written, and read a leading 1 as the +1", () => {
    for (const typed of ["+1 567 345 6789", "+15673456789", "+1 (567) 345-6789", "1-567-345-6789"]) {
      assert.equal(show(typed), "+1 (567) 345-6789", typed);
    }
  });

  it("are the same once formatted", () => {
    assert.equal(show("(567) 345-6789"), "(567) 345-6789");
    assert.equal(show("+1 (567) 345-6789"), "+1 (567) 345-6789");
  });

  it("include Canada, whatever country is picked", () => {
    assert.equal(show("416 555 2368", "CA"), "(416) 555-2368");
    assert.equal(show("+1 416 555 2368", "IN"), "+1 (416) 555-2368");
  });
});

describe("numbers from India", () => {
  it("never pass for North American numbers", () => {
    // 987 isn't a North American area code: with the US picked it stays as written.
    assert.equal(show("98765 43210", "US"), "98765 43210");
    assert.equal(formatPhone("98765 43210", "US").tel, null);
  });

  it("read as Indian when India is picked, or with +91 anywhere", () => {
    assert.equal(show("98765 43210", "IN"), "+91 98765 43210");
    assert.equal(show("9876543210", "IN"), "+91 98765 43210");
    assert.equal(show("+91 98765 43210", "US"), "+91 98765 43210");
    assert.equal(formatPhone("98765 43210", "IN").tel, "+919876543210");
  });
});

describe("numbers from elsewhere", () => {
  it("show internationally, read in their own country when written without +", () => {
    const cases: [string, Parameters<typeof formatPhone>[1], string][] = [
      ["020 7946 0018", "GB", "+44 20 7946 0018"],
      ["030 12345678", "DE", "+49 30 12345678"],
      ["06 12 34 56 78", "FR", "+33 6 12 34 56 78"],
      ["06 1234 5678", "IT", "+39 06 1234 5678"], // Italy keeps its 0
      ["0412 345 678", "AU", "+61 412 345 678"],
      ["03-1234-5678", "JP", "+81 3 1234 5678"],
      ["138 0013 8000", "CN", "+86 138 0013 8000"],
      ["(11) 91234-5678", "BR", "+55 11 91234 5678"],
      ["55 1234 5678", "MX", "+52 55 1234 5678"],
    ];
    for (const [typed, country, expected] of cases) {
      assert.equal(show(typed, country), expected, `${typed} (${country})`);
    }
  });

  it("follow their own +country code whatever country is picked", () => {
    assert.equal(show("+44 20 7946 0018", "US"), "+44 20 7946 0018");
    assert.equal(show("+49 30 12345678", "IN"), "+49 30 12345678");
  });
});

describe("every number", () => {
  it("dials the full international number", () => {
    assert.equal(formatPhone("567 345 6789").tel, "+15673456789");
    assert.equal(formatPhone("+1 567 345 6789").tel, "+15673456789");
    assert.equal(formatPhone("020 7946 0018", "GB").tel, "+442079460018");
  });

  it("is left as written when it can't exist, has words, or is empty", () => {
    for (const typed of ["067 345 6789", "345 6789", "567 345 6789 ext. 12", "911", ""]) {
      assert.deepEqual(formatPhone(typed), { display: typed, tel: null, country: null }, typed);
    }
  });
});

describe("a number's country", () => {
  it("is a country the app serves, or the US", () => {
    assert.equal(cleanPhoneCountry("in"), "IN");
    assert.equal(cleanPhoneCountry(" GB "), "GB");
    assert.equal(cleanPhoneCountry("RU"), "US");
    assert.equal(cleanPhoneCountry("XX"), "US");
    assert.equal(cleanPhoneCountry(undefined), "US");
    assert.equal(PHONE_COUNTRIES.includes("RU" as never), false);
    assert.ok(PHONE_COUNTRIES.length > 200);
    assert.equal(callingCode("IN"), "+91");
  });

  it("is guessed from the browser's languages", () => {
    assert.equal(guessPhoneCountry(["en-IN", "en"]), "IN");
    assert.equal(guessPhoneCountry(["de", "de-DE"]), "DE");
    assert.equal(guessPhoneCountry(["zh-Hant-TW"]), "TW");
    assert.equal(guessPhoneCountry(["ru-RU", "en-GB"]), "GB");
    assert.equal(guessPhoneCountry(["en"]), "US");
    assert.equal(guessPhoneCountry([]), "US");
  });
});

describe("typing a number", () => {
  /** Types the text one character at a time, as a person would. */
  function typeOut(text: string, country: Parameters<typeof typePhone>[2] = "US") {
    let state = { value: "", caret: 0, country };
    for (const char of text) {
      const raw = state.value.slice(0, state.caret) + char + state.value.slice(state.caret);
      state = typePhone(raw, state.caret + 1, state.country);
    }
    return state;
  }

  it("formats a US number the US way, digit by digit", () => {
    const steps: string[] = [];
    let state = { value: "", caret: 0, country: "US" as const };
    for (const digit of "5673456789") {
      state = typePhone(state.value + digit, state.value.length + 1, state.country) as typeof state;
      steps.push(state.value);
    }
    assert.deepEqual(steps, [
      "5",
      "56",
      "(567)",
      "(567) 3",
      "(567) 34",
      "(567) 345",
      "(567) 345-6",
      "(567) 345-67",
      "(567) 345-678",
      "(567) 345-6789",
    ]);
    assert.equal(state.caret, state.value.length);
  });

  it("formats every country the way it writes numbers at home", () => {
    assert.equal(typeOut("02079460018", "GB").value, "020 7946 0018");
    assert.equal(typeOut("9876543210", "IN").value, "98765 43210");
    assert.equal(typeOut("0612345678", "FR").value, "06 12 34 56 78");
    assert.equal(typeOut("09012345678", "JP").value, "090-1234-5678");
    assert.equal(typeOut("11961234567", "BR").value, "(11) 96123-4567");
  });

  it("follows a + code to its country, keeping the US form after +1", () => {
    assert.deepEqual(typeOut("+442079460018", "US"), {
      value: "+44 20 7946 0018",
      caret: 16,
      country: "GB",
    });
    assert.equal(typeOut("+919876543210", "US").country, "IN");
    assert.equal(typeOut("+15673456789", "IN").value, "+1 (567) 345-6789");
    assert.equal(typeOut("+15673456789", "IN").country, "US");
    // Kazakhstan shares +7 with Russia: its own numbers switch the flag…
    assert.equal(typeOut("+77011234567", "US").country, "KZ");
    // …a Moscow number never does: Russia isn't served, and it isn't Kazakh.
    assert.equal(typeOut("+74951234567", "US").country, "US");
    assert.equal(typeOut("+7", "US").country, "US");
  });

  it("drops letters and anything but a leading +", () => {
    assert.equal(typePhone("567-abc-345+6789", 16, "US").value, "(567) 345-6789");
  });

  it("ignores a label pasted before the number, keeping its +", () => {
    const pasted = typePhone("Tel: +44 20 7946 0018", 21, "US");
    assert.equal(pasted.value, "+44 20 7946 0018");
    assert.equal(pasted.country, "GB");
    assert.equal(typePhone("Mobile 567.345.6789", 19, "US").value, "(567) 345-6789");
  });

  it("keeps an extension in sight, never folded into the number", () => {
    for (const pasted of ["567-345-6789 x12", "(567) 345-6789 ext. 12", "567 345 6789 #12"]) {
      assert.equal(typePhone(pasted, pasted.length, "US").value, "(567) 345-6789 x12", pasted);
    }
    // Typed a character at a time, the extension's digits stay the extension's.
    let state = { value: "", caret: 0, country: "US" as const };
    for (const char of "5673456789 x12") {
      const raw = state.value.slice(0, state.caret) + char + state.value.slice(state.caret);
      state = typePhone(raw, state.caret + 1, state.country) as typeof state;
    }
    assert.equal(state.value, "(567) 345-6789 x12");
    assert.equal(state.caret, state.value.length);
    // Backspace past the x gives the plain number back.
    assert.equal(typePhone("(567) 345-6789 ", 15, "US").value, "(567) 345-6789");
    // An x before any digit isn't an extension.
    assert.equal(typePhone("x", 1, "US").value, "");
  });

  it("says an extension can't be saved yet, with what to remove", () => {
    assert.equal(
      phoneProblem("(567) 345-6789 x12", "US"),
      "Extensions can't be saved yet. Remove “x12” to save this number.",
    );
    assert.equal(
      phoneProblem("(567) 345-6789 x", "US"),
      "Extensions can't be saved yet. Remove the “x” to save this number.",
    );
  });

  it("keeps the caret beside the same digit when a digit goes in the middle", () => {
    // "(567) 345-678|9" ← typing 0 after the 8 makes 11 digits: too long to format.
    const middle = typePhone("(567) 345-6789", 2, "US");
    assert.equal(middle.value, "(567) 345-6789");
    assert.equal(middle.caret, 2);
    // Typing 4 between "(56" and "7" in "(567) 345": "(564) 734-5", caret after the 4.
    const inserted = typePhone("(5647) 345", 4, "US");
    assert.equal(inserted.value, "(564) 734-5");
    assert.equal(inserted.caret, 4);
  });

  it("erases the digit beyond a bracket, space or dash, not the formatting", () => {
    // Backspace just after "(567) ": the space and bracket go nowhere, the 7 does.
    assert.deepEqual(eraseAcross("(567) 345-6789", 6, "back"), {
      raw: "(56) 345-6789",
      caret: 3,
    });
    assert.equal(typePhone("(56) 345-6789", 3, "US").value, "(563) 456-789");
    // Delete just before "-6789": the 6 goes.
    assert.deepEqual(eraseAcross("(567) 345-6789", 9, "forward"), {
      raw: "(567) 345-789",
      caret: 9,
    });
    // On a digit, the field's own Backspace is right.
    assert.equal(eraseAcross("(567) 345-6789", 4, "back"), null);
    assert.equal(eraseAcross("(567)", 0, "back"), null);
  });

  it("shows each country's own example as the placeholder", () => {
    assert.equal(phoneExample("US"), "(201) 555-0123");
    assert.equal(phoneExample("GB"), "07400 123456");
    assert.equal(phoneExample("JP"), "090-1234-5678");
  });
});

describe("a saved number back in its field", () => {
  it("is written the way its country writes it, with its flag", () => {
    assert.deepEqual(
      phoneField({ value: "+44 20 7946 0018", tel: "+442079460018", country: "GB" }, "US"),
      { value: "020 7946 0018", country: "GB" },
    );
    assert.deepEqual(phoneField({ value: "(567) 345-6789", tel: "+15673456789", country: "US" }, "US"), {
      value: "(567) 345-6789",
      country: "US",
    });
    // A +1 that was written stays.
    assert.deepEqual(
      phoneField({ value: "+1 (567) 345-6789", tel: "+15673456789", country: "US" }, "US"),
      { value: "+1 (567) 345-6789", country: "US" },
    );
    // One that couldn't be read comes back as written.
    assert.deepEqual(phoneField({ value: "98765 43210", country: "US" }, "US"), {
      value: "98765 43210",
      country: "US",
    });
  });

  it("is read again when its country is changed", () => {
    // An Indian mobile typed while the US was picked.
    assert.equal(switchPhoneCountry("98765 43210", "IN"), "98765 43210");
    assert.equal(formatPhone(switchPhoneCountry("98765 43210", "IN"), "IN").display, "+91 98765 43210");
    // Written with its code: the digits stay, the old code goes.
    assert.equal(switchPhoneCountry("+44 20 7946 0018", "GB"), "020 7946 0018");
    assert.equal(switchPhoneCountry("+1 (567) 345-6789", "CA"), "(567) 345-6789");
  });
});

describe("searching the country picker", () => {
  const india = { name: "India", code: "IN", dial: "+91" };
  const iceland = { name: "Iceland", code: "IS", dial: "+354" };
  const png = { name: "Papua New Guinea", code: "PG", dial: "+675" };
  const indonesia = { name: "Indonesia", code: "ID", dial: "+62" };

  it("ranks a name's start first, then a word in it, then codes", () => {
    assert.equal(countrySearchScore(india, "ind"), 1);
    assert.equal(countrySearchScore(png, "guinea"), 0.9);
    assert.equal(countrySearchScore(india, "IN"), 1); // "in" also starts "India"
    assert.equal(countrySearchScore(indonesia, "id"), 0.85);
    assert.equal(countrySearchScore(india, "91"), 0.8);
    assert.equal(countrySearchScore(india, "+91"), 0.8);
    assert.equal(countrySearchScore(india, "9"), 0.6);
  });

  it("doesn't match letters scattered through a name, or the wrong dial code", () => {
    assert.equal(countrySearchScore(iceland, "indi"), 0);
    assert.equal(countrySearchScore(iceland, "91"), 0);
    assert.equal(countrySearchScore(india, "zz"), 0);
    assert.equal(countrySearchScore(india, "  "), 1);
  });
});

describe("checking a field's number", () => {
  it("finds nothing wrong with a real number for its country", () => {
    assert.equal(phoneProblem("(567) 345-6789", "US"), null);
    assert.equal(phoneProblem("98765 43210", "IN"), null);
    assert.equal(phoneProblem("+44 20 7946 0018", "US"), null);
    assert.equal(phoneProblem("+7 701 123 4567", "US"), null); // Kazakhstan
    assert.equal(phoneProblem("", "US"), null);
  });

  it("names exactly what's wrong", () => {
    // The right length, but no such area code: the number from the bug report.
    assert.equal(
      phoneProblem("(955) 678-3456", "US"),
      "Area code 955 isn't in use. Check the number, or pick another country.",
    );
    // An Indian mobile typed while the US was picked looks like (987) 654-3210.
    assert.equal(
      phoneProblem("(987) 654-3210", "US"),
      "Area code 987 isn't in use. Check the number, or pick another country.",
    );
    assert.equal(phoneProblem("(567) 345", "US"), "Too short for a number in the United States.");
    assert.equal(phoneProblem("567 345 6789 0123", "US"), "Too long for a number in the United States.");
    assert.equal(phoneProblem("+44 20", "US"), "Too short for a number in the United Kingdom.");
    assert.equal(phoneProblem("98765", "IN"), "Too short for a number in India.");
    assert.equal(
      phoneProblem("020 7946", "GB"),
      "That isn't a number in use in the United Kingdom. Check the number, or pick another country.",
    );
    assert.equal(
      phoneProblem("+99 123", "US"),
      "There's no country with that code. Check the digits after the +.",
    );
    assert.equal(phoneProblem("+7 495 123-45-67", "US"), "Numbers from Russia can't be added.");
  });

  it("uses the same unserved countries as sign-up", () => {
    for (const code of UNSERVED_COUNTRIES) {
      assert.equal(PHONE_COUNTRIES.includes(code as never), false, code);
    }
  });

  it("shows placeholders the way people type them at home", () => {
    assert.equal(phoneExample("IN"), "81234 56789");
    assert.equal(phoneExample("DE"), "01512 3456789");
  });
});

describe("an unserved country's numbers", () => {
  it("are never filed under a country that shares their code", () => {
    // +7 is Russia and Kazakhstan: a Moscow number gets no country, not Kazakhstan.
    assert.equal(formatPhone("+7 495 123-45-67").country, null);
    assert.equal(formatPhone("+7 701 123 4567").country, "KZ");
  });
});

describe("a phone row as a save sends it", () => {
  it("keeps the country of a row with a number", () => {
    assert.deepEqual(phoneRowInput({ label: "mobile", value: "(416) 555-0123", country: "CA" }), {
      label: "mobile",
      value: "(416) 555-0123",
      country: "CA",
    });
  });

  it("sends no country for an empty row, so a pre-selected flag isn't an edit", () => {
    const untouched = phoneRowInput({ label: "mobile", value: "", country: "" });
    const preselected = phoneRowInput({ label: "mobile", value: "", country: "CA" });
    assert.equal(preselected.country, undefined);
    assert.equal(JSON.stringify(preselected), JSON.stringify(untouched));
  });

  it("treats spaces as empty", () => {
    assert.equal(phoneRowInput({ label: "mobile", value: "   ", country: "CA" }).country, undefined);
  });

  it("sends nothing for a number whose country isn't known", () => {
    assert.equal(phoneRowInput({ label: "mobile", value: "+44 20 7946 0018", country: "" }).country, undefined);
  });

  it("counts a new number or a changed country on a number as a change", () => {
    const blank = JSON.stringify(phoneRowInput({ label: "mobile", value: "", country: "CA" }));
    const typed = JSON.stringify(phoneRowInput({ label: "mobile", value: "(416) 555-0123", country: "CA" }));
    const moved = JSON.stringify(phoneRowInput({ label: "mobile", value: "(416) 555-0123", country: "US" }));
    assert.notEqual(typed, blank);
    assert.notEqual(moved, typed);
  });
});
