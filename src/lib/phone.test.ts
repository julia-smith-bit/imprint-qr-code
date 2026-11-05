import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PHONE_COUNTRIES,
  callingCode,
  cleanPhoneCountry,
  formatPhone,
  guessPhoneCountry,
  rereadPhone,
} from "./phone.ts";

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

  it("include Canada, on any page that names its country", () => {
    assert.equal(show("416 555 2368", "CA"), "(416) 555-2368");
    assert.equal(show("+1 416 555 2368", "IN"), "+1 (416) 555-2368");
  });
});

describe("numbers from India", () => {
  it("never pass for North American numbers", () => {
    // 987 isn't a North American area code: on a US page it stays as written.
    assert.equal(show("98765 43210", "US"), "98765 43210");
    assert.equal(formatPhone("98765 43210", "US").tel, null);
  });

  it("read as Indian on an Indian page, or with +91 anywhere", () => {
    assert.equal(show("98765 43210", "IN"), "+91 98765 43210");
    assert.equal(show("9876543210", "IN"), "+91 98765 43210");
    assert.equal(show("+91 98765 43210", "US"), "+91 98765 43210");
    assert.equal(formatPhone("98765 43210", "IN").tel, "+919876543210");
  });
});

describe("numbers from elsewhere", () => {
  it("show internationally, read in the page's country when written without +", () => {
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

  it("follow their own +country code whatever the page's country", () => {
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
      assert.deepEqual(formatPhone(typed), { display: typed, tel: null }, typed);
    }
  });
});

describe("a page's phone country", () => {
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

describe("changing a page's phone country", () => {
  it("keeps numbers that were real in the old country, and reads the rest in the new one", () => {
    // A US number stays a US number: it gains its +1 rather than turning Indian.
    assert.equal(rereadPhone("(567) 345-6789", "US", "IN"), "+1 (567) 345-6789");
    // An Indian mobile typed on a page still set to the US is read as Indian.
    assert.equal(rereadPhone("98765 43210", "US", "IN"), "+91 98765 43210");
    // Numbers with their own code don't move.
    assert.equal(rereadPhone("+44 20 7946 0018", "US", "IN"), "+44 20 7946 0018");
    assert.equal(rereadPhone("", "US", "IN"), "");
  });
});
