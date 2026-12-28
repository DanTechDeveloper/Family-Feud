<?php

namespace App\Models;

use Database\Factories\SurveyFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['title'])]
class Survey extends Model
{
    /** @use HasFactory<SurveyFactory> */
    use HasFactory;

    public const FAST_MONEY_QUESTION_COUNT = 5;

    public const FAST_MONEY_ANSWER_COUNT = 5;

    /**
     * @return HasMany<Question, $this>
     */
    public function questions(): HasMany
    {
        return $this->hasMany(Question::class)->orderBy('position');
    }

    /**
     * @return HasMany<Question, $this>
     */
    public function mainQuestions(): HasMany
    {
        return $this->questions()->where('kind', Question::KIND_MAIN);
    }

    /**
     * @return HasMany<Question, $this>
     */
    public function fastMoneyQuestions(): HasMany
    {
        return $this->questions()->where('kind', Question::KIND_FAST_MONEY);
    }
}
